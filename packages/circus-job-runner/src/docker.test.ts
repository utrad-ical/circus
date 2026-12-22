import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { unpackTar } from 'modern-tar';
import { runnerEvent } from '@utrad-ical/circus-api-schema/job-runner';
import { runnerConfig } from './config.ts';
import { dockerEngine, gpuRequests } from './docker.ts';
import { readDockerLogs } from './dockerLogs.ts';
import { createRunner } from './runner.ts';
import { client } from './testHelper.ts';

test('demultiplexes split Docker frames, including UTF-8 split across frames', async () => {
  const frame = (channel: number, data: Buffer) => {
    const header = Buffer.alloc(8);
    header[0] = channel;
    header.writeUInt32BE(data.length, 4);
    return Buffer.concat([header, data]);
  };
  const text = Buffer.from('肺');
  const bytes = Buffer.concat([
    frame(1, text.subarray(0, 1)),
    frame(2, Buffer.from('!')),
    frame(1, text.subarray(1))
  ]);
  async function* pieces() {
    for (const byte of bytes) yield Buffer.of(byte);
  }
  const messages: string[] = [];
  await readDockerLogs(pieces(), (type, s) => messages.push(type + ':' + s));
  assert.deepEqual(messages, ['stderr:!', 'stdout:肺']);
  await assert.rejects(
    readDockerLogs(
      (async function* () {
        yield bytes.subarray(0, -1);
      })(),
      () => {}
    ),
    /Incomplete/
  );
});

test('GPU selection is local to a runner', () => {
  assert.deepEqual(gpuRequests(undefined), []);
  assert.equal(gpuRequests('all')[0].Count, -1);
  assert.deepEqual(gpuRequests([1, 'GPU-abc'])[0].DeviceIDs, ['1', 'GPU-abc']);
});

test(
  'executes a container by immutable ID, exposes its output and detects nonzero exit',
  { timeout: 30000 },
  async t => {
    const workDir = await fs.mkdtemp(
      path.join(import.meta.dirname, '..', 'tmp-runner-')
    );
    t.after(() => fs.rm(workDir, { recursive: true, force: true }));
    const config = runnerConfig.parse({
      workDir,
      id: randomUUID(),
      plugins: [
        { image: 'circus-missing-' + randomUUID() },
        { image: 'circus-mock-succeed' },
        { image: 'circus-mock-succeed', timeout: 1 },
        { image: 'circus-mock-error' },
        { image: 'circus-mock-timeout', timeout: 1 }
      ]
    });
    const runner = await createRunner(config, dockerEngine(config));
    t.after(() => runner.close());
    const { request, submit } = client(runner);
    const [success, error, timeout] = [...runner.plugins.keys()];
    const health = await request('/health');
    assert.equal(health.status, 200);
    assert.partialDeepStrictEqual(await health.json(), {
      status: 'degraded',
      pluginErrors: [
        { image: config.plugins[0].image, code: 'image_not_found' },
        {
          image: 'circus-mock-succeed',
          pluginId: success,
          code: 'duplicate_image'
        }
      ]
    });
    assert.equal(
      runner.plugins.get(success)?.options.timeout,
      config.plugins[1].timeout
    );
    assert.equal((await (await request('/plugins')).json()).length, 3);
    assert.equal((await request(`/plugins/${success}/displays`)).status, 404);
    assert.equal((await submit('success', success)).status, 202);
    const logs = await (await request('/logs/success')).text();
    const events = logs
      .split('\n')
      .filter(l => l.startsWith('data: '))
      .map(l => runnerEvent.parse(JSON.parse(l.slice(6))));
    assert.equal(events.at(-1)?.type, 'finished');
    assert.match(
      events.map(e => e.message).join(''),
      /Job successfully finished/
    );
    const res = await request('/result/success');
    assert.equal(res.status, 200);
    const entries = await unpackTar(res.body!);
    assert.ok(entries.some(e => e.header.name === 'results.json'));
    assert.equal((await submit('error', error)).status, 202);
    assert.match(await (await request('/logs/error')).text(), /event: failed/);
    assert.equal(runner.status('error')?.exitCode, 5);
    assert.equal((await request('/result/error')).status, 409);
    assert.equal((await submit('timeout', timeout)).status, 202);
    assert.match(await (await request('/logs/timeout')).text(), /timed out/);
    assert.equal(runner.status('timeout')?.status, 'failed');
  }
);
