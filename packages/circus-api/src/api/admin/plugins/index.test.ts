import assert from 'node:assert/strict';
import { describe, test, before, after, beforeEach } from 'node:test';
import type { ApiTest } from '../../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../../test/util-routes.ts';
import { setUpMongoFixture } from '../../../test/util-mongo.ts';
import type { TestHttpClient } from '../../../test/util-http.ts';
import httpStatus from 'http-status';
import { packTar } from 'modern-tar';
import path from 'node:path';
import fs from 'node:fs/promises';

let apiTest: ApiTest, client: TestHttpClient;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  client = apiTest.clients.alice;
});
after(async () => await apiTest.tearDown());

describe('admin/plugins', () => {
  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['pluginDefinitions']);
  });

  test('lists plug-ins', async () => {
    const res = await client.get('api/admin/plugins');
    assert.equal(res.status, 200);
    assert.ok(res.data.items instanceof Array);
    assert.equal(
      res.data.items.some(
        (p: any) => p.pluginName === 'MOCK-VALIDATION-FAILURE'
      ),
      true
    );
  });

  test('updates a plug-in', async () => {
    const res = await client.get('api/admin/plugins');
    const pluginId = res.data.items[0].pluginId;
    const res2 = await client.patch(`api/admin/plugins/${pluginId}`, {
      pluginName: 'NEW-NAME'
    });
    assert.equal(res2.status, 204);
    const res3 = await client.get('api/admin/plugins');
    assert.equal(
      res3.data.items.some((p: any) => p.pluginName === 'NEW-NAME'),
      true
    );
  });

  test('prevents two simultaneous edits from creating the same name and version', async () => {
    const { data } = await client.get('api/admin/plugins');
    const responses = await Promise.all(
      data.items.slice(0, 2).map(({ pluginId }: { pluginId: string }) =>
        client.patch('api/admin/plugins/' + pluginId, {
          pluginName: 'SAME-NAME',
          version: '1.0.0'
        })
      )
    );
    assert.deepEqual(responses.map(r => r.status).sort(), [204, 409]);
  });

  test('keeps the plug-in ID and type unchanged', async () => {
    const res = await client.get('api/admin/plugins');
    const pluginId = res.data.items[0].pluginId;
    for (const data of [{ pluginId: 'other' }, { type: 'CAD' }]) {
      const res2 = await client.patch(`api/admin/plugins/${pluginId}`, data);
      assert.equal(res2.status, httpStatus.BAD_REQUEST);
    }
  });

  test('denies access to the plug-in list without the manageServer privilege', async () => {
    const res = await apiTest.clients.bob.get('api/admin/plugins');
    assert.equal(res.status, httpStatus.FORBIDDEN);
  });

  test('identifies the invalid field in a plug-in update', async () => {
    const res = await client.get('api/admin/plugins');
    const pluginId = res.data.items[0].pluginId;
    const res2 = await client.request({
      method: 'patch',
      url: `api/admin/plugins/${pluginId}`,
      data: { pluginName: 42 }
    });
    assert.equal(res2.status, httpStatus.BAD_REQUEST);
    // The admin editor shows complaints by this path
    assert.deepEqual(res2.data.issues[0].path, ['pluginName']);
  });

  test('returns plug-ins matching the search filter', async () => {
    const res = await client.get('api/admin/plugins', {
      params: { filter: JSON.stringify({ type: 'CAD' }) }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 3);
  });

  test('registers a discovered image and stores its display without Docker access', async t => {
    const pluginId = 'a'.repeat(64);
    const cache = path.join(
      import.meta.dirname,
      '../../../../test/plugin-cache',
      pluginId
    );
    t.after(() => fs.rm(cache, { recursive: true, force: true }));
    assert.equal(
      (await client.post('api/admin/plugins', { pluginId })).status,
      404
    );
    const manifest = {
      pluginName: 'NEW-PLUGIN',
      version: '1.0.0',
      description: 'Test',
      inputs: { maxSeries: 1, filters: 'modality:MR' }
    };
    const bytes = await packTar([
      {
        header: { name: './remoteEntry.js', type: 'file', size: 5 },
        body: 'Hello'
      }
    ]);
    t.mock.method(
      apiTest.jobManager,
      'loadPlugin',
      async (
        _id: string,
        extract: (stream: ReadableStream<Uint8Array>) => Promise<void>
      ) => {
        await extract(new Response(bytes).body!);
        return manifest;
      }
    );
    manifest.inputs.filters = 'patientId:*';
    assert.equal(
      (await client.post('api/admin/plugins', { pluginId })).status,
      422
    );
    manifest.inputs.filters = 'modality:MR';
    const result = await client.post('api/admin/plugins', { pluginId });
    assert.equal(result.status, 201);
    assert.equal(
      (await client.post('api/admin/plugins', { pluginId })).status,
      409
    );
    assert.equal(
      (await client.post('api/admin/plugins', { pluginId: 'b'.repeat(64) }))
        .status,
      409
    );
    const plugins = await client.get('api/admin/plugins');
    const plugin = plugins.data.items.find((p: any) => p.pluginId === pluginId);
    assert.equal(plugin.pluginName, manifest.pluginName);
    assert.equal(plugin.type, 'CAD');
    assert.deepEqual(plugin.inputs, manifest.inputs);
    const url = 'api/admin/plugins/' + pluginId;
    assert.equal(
      (await client.patch(url, { inputs: { filters: 'patientId:*' } })).status,
      400
    );
    const override = { minSeries: 2, filters: ['modality:CT', 'width:>=128'] };
    assert.equal((await client.patch(url, { inputs: override })).status, 204);
    assert.deepEqual(
      (await client.get('api/admin/plugins')).data.items.find(
        (p: any) => p.pluginId === pluginId
      ).inputs,
      override
    );
    assert.equal((await client.patch(url, { inputs: {} })).status, 204);

    assert.equal('runConfiguration' in plugin, false);
    assert.equal(
      (await client.get('api/plugin-displays/' + pluginId + '/remoteEntry.js'))
        .data,
      'Hello'
    );
    assert.deepEqual(
      JSON.parse(await fs.readFile(path.join(cache, 'plugin.json'), 'utf8')),
      manifest
    );
  });

  test('refreshes only the display files and keeps them after a failed refresh', async t => {
    const pluginId =
      'd135e1fbb368e35f940ae8e6deb171e90273958dc3938de5a8237b73bb42d9c2';
    const cache = path.join(
      import.meta.dirname,
      '../../../../test/plugin-cache',
      pluginId
    );
    t.after(() => fs.rm(cache, { recursive: true, force: true }));
    const url = 'api/admin/plugins/' + pluginId + '/displays';
    const file = 'api/plugin-displays/' + pluginId + '/remoteEntry.js';
    const before = (await client.get('api/plugins/' + pluginId)).data;
    assert.equal((await apiTest.clients.bob.post(url, {})).status, 403);
    assert.equal((await client.post(url, {})).status, 404);
    let entry = 'remoteEntry.js';
    let content = 'first';
    t.mock.method(
      apiTest.jobManager,
      'loadPlugin',
      async (
        id: string,
        extract: (stream: ReadableStream<Uint8Array>) => Promise<void>
      ) => {
        assert.equal(id, pluginId);
        const bytes = await packTar([
          {
            header: { name: entry, type: 'file', size: content.length },
            body: content
          }
        ]);
        await extract(new Response(bytes).body!);
        return { pluginName: 'Original', version: '0.1.0' };
      }
    );
    assert.equal((await client.post(url, {})).status, 204);
    assert.equal((await client.get(file)).data, 'first');
    content = 'second';
    assert.equal((await client.post(url, {})).status, 204);
    entry = 'other.js';
    assert.equal((await client.post(url, {})).status, 422);
    assert.equal((await client.get(file)).data, 'second');
    assert.deepEqual(
      (await client.get('api/plugins/' + pluginId)).data,
      before
    );
  });

  test('serializes runner toggles and requires confirmation for the last assignment', async t => {
    const pluginId =
      'd135e1fbb368e35f940ae8e6deb171e90273958dc3938de5a8237b73bb42d9c2';
    const url = 'api/admin/plugins/' + pluginId + '/runners/';
    t.mock.method(apiTest.jobManager, 'runners', () =>
      ['first', 'second'].map(id => ({ id, plugins: [{ pluginId }] }))
    );
    const saved = async () =>
      (await apiTest.database.db
        .collection('pluginDefinitions')
        .findOne({ pluginId }))!.disabledRunnerIds;
    const disable = { enabled: false };
    assert.equal(
      (await apiTest.clients.bob.patch(url + 'first', disable)).status,
      403
    );
    assert.equal((await client.patch(url + 'missing', disable)).status, 404);
    assert.equal(
      (await client.patch(url + 'first', { enabled: 1 })).status,
      400
    );
    assert.equal(await saved(), undefined);
    const responses = await Promise.all(
      ['first', 'second'].map(id => client.patch(url + id, disable))
    );
    assert.deepEqual(responses.map(r => r.status).sort(), [204, 409]);
    const [disabled] = await saved();
    const other = disabled === 'first' ? 'second' : 'first';
    assert.equal(
      (
        await client.patch(url + other, {
          ...disable,
          confirmDisableLast: true
        })
      ).status,
      204
    );
    assert.deepEqual(await saved(), [disabled, other]);
    assert.equal(
      (await client.patch(url + disabled, { enabled: true })).status,
      204
    );
    assert.deepEqual(await saved(), [other]);
    const plugin = await client.get('api/plugins/' + pluginId);
    assert.equal(plugin.status, 200);
    assert.equal('disabledRunnerIds' in plugin.data, false);
  });

  test('only administrators can inspect runners and their published images', async t => {
    const url = 'api/admin/job-runners';
    assert.equal((await apiTest.clients.bob.get(url)).status, 403);
    t.mock.method(apiTest.jobManager, 'runners', () => [
      {
        id: 'local',
        running: 0,
        slotJobIds: [],
        version: '2.0.0',
        checkedAt: new Date(),
        error: null,
        maxConcurrency: 1,
        retryAt: null,
        endpoint: 'http://job-runner:8080',
        status: 'degraded',
        pluginErrors: [
          {
            image: 'unknown:1',
            code: 'image_not_found',
            message: 'Docker image not found.'
          }
        ],
        plugins: [
          {
            pluginId: 'a'.repeat(64),
            enabled: true,
            manifest: {
              pluginName: 'Test',
              version: '1.0.0',
              privateField: 'unused'
            }
          }
        ]
      }
    ]);
    const res = await client.get(url);
    assert.equal(res.status, 200);
    assert.equal(res.data[0].status, 'degraded');
    assert.equal(res.data[0].pluginErrors[0].code, 'image_not_found');
    assert.deepEqual(res.data[0].plugins, [
      {
        pluginName: 'Test',
        version: '1.0.0',
        pluginId: 'a'.repeat(64),
        enabled: true
      }
    ]);
  });
});
