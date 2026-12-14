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
      description: 'Test'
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
        status: 'healthy',
        plugins: [
          {
            pluginId: 'a'.repeat(64),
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
    assert.deepEqual(res.data[0].plugins, [
      { pluginName: 'Test', version: '1.0.0', pluginId: 'a'.repeat(64) }
    ]);
  });
});
