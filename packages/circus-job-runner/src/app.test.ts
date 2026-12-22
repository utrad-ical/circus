import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { packTar } from 'modern-tar';
import { createStdoutLogger, type Logger } from '@utrad-ical/circus-lib';
import { runnerConfig } from './config.ts';
import { createRunner } from './runner.ts';
import type { Engine } from './docker.ts';
import { openJournal } from './journal.ts';
import { client, input } from './testHelper.ts';

const pluginId = 'a'.repeat(64);
const manifest = { pluginName: 'Test', version: '1.0.0' };
const setup = async (
  t: TestContext,
  run: Engine['run'] = async () => 0,
  logger?: Logger
) => {
  const workDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'circus-job-runner-')
  );
  const config = runnerConfig.parse({
    workDir,
    id: 'test',
    plugins: [{ image: 'test' }],
    maxConcurrency: 1
  });
  const engine: Engine = {
    ping: async () => {},
    cleanup: async () => {},
    inspect: async () => ({ pluginId, manifest }),
    displays: async () => new Response('display').body,
    run
  };
  const runner = await createRunner(config, engine, logger);
  t.after(async () => {
    runner.close();
    await fs.rm(workDir, { recursive: true, force: true });
  });
  return { ...client(runner), runner, engine, config };
};

test('keeps CAD output and raw request and error data out of service logs', async t => {
  const lines: string[] = [];
  const logger = createStdoutLogger('job-runner', 'info', {
    write: line => lines.push(line)
  });
  const { request, submit, engine } = await setup(
    t,
    async ({ write }) => {
      write('stderr', 'private CAD output');
      throw new Error('private Docker error');
    },
    logger
  );
  await request('/health');
  await request('/plugins');
  assert.equal(lines.length, 0);
  await submit('job', pluginId);
  const logs = await (await request('/logs/job')).text();
  assert.match(logs, /private CAD output/);
  assert.match(logs, /event: failed/);
  engine.displays = async () => {
    throw new Error('private display error');
  };
  const res = await request(`/plugins/${pluginId}/displays?private=query`);
  assert.equal(res.status, 500);
  assert.doesNotMatch(lines.join(''), /private|runner-test/);
  const [start, failure, http] = lines.map(line => JSON.parse(line));
  assert.partialDeepStrictEqual(start, {
    level: 30,
    requestId: 'job',
    pluginId
  });
  assert.partialDeepStrictEqual(failure, {
    level: 50,
    requestId: 'job',
    pluginId,
    status: 'failed',
    err: { type: 'Error' }
  });
  assert.partialDeepStrictEqual(http, {
    level: 50,
    status: 500,
    route: '/plugins/:pluginId/displays',
    err: { type: 'Error' }
  });
});

test('protects even health and manifests and only serves configured images', async t => {
  const { app, request, engine, submit } = await setup(t);
  for (const url of ['/health', '/plugins', '/logs/test', '/result/test']) {
    assert.equal((await app.request(url)).status, 401);
    assert.equal(
      (await app.request(url, { headers: { Authorization: 'Bearer other' } }))
        .status,
      401
    );
  }
  assert.equal(
    (
      await app.request('/health', {
        headers: { Authorization: 'Basic malformed' }
      })
    ).status,
    401
  );
  assert.deepEqual(await (await request('/plugins')).json(), [
    { pluginId, manifest }
  ]);
  assert.equal(
    await (await request('/plugins/' + pluginId + '/displays')).text(),
    'display'
  );
  assert.equal(
    (await request('/plugins/' + 'b'.repeat(64) + '/displays')).status,
    404
  );
  assert.equal((await submit('job', 'b'.repeat(64))).status, 404);
  assert.equal((await submit('../invalid', pluginId)).status, 400);
  assert.equal((await submit('job', 'test:latest')).status, 400);
  engine.ping = async () => {
    throw new Error('offline');
  };
  assert.equal((await request('/health')).status, 503);
  assert.equal((await submit('offline', pluginId)).status, 503);
});

test('startup Docker failures leave only authenticated diagnostics until restart', async t => {
  const { config, engine, runner } = await setup(t);
  runner.close();
  const db = openJournal(path.join(config.workDir, config.id, 'runner.sqlite'));
  db.start('interrupted', pluginId);
  db.close();
  for (const step of ['ping', 'cleanup'] as const) {
    const failing = {
      ...engine,
      [step]: async () => {
        throw Object.assign(new Error('private Docker error'), {
          code: 'EACCES'
        });
      }
    };
    const stopped = await createRunner(config, failing);
    try {
      failing[step] = engine[step];
      const { app, request, submit } = client(stopped);
      assert.equal((await app.request('/health')).status, 401);
      const res = await request('/health');
      assert.equal(res.status, 503);
      const health = await res.json();
      assert.equal(health.status, 'unhealthy');
      assert.match(
        health.error,
        step === 'ping' ? /Permission denied/ : /clean up/
      );
      assert.doesNotMatch(health.error, /private/);
      assert.equal((await submit('new', pluginId)).status, 503);
      assert.equal(stopped.status('interrupted')?.status, 'running');
    } finally {
      stopped.close();
    }
  }
  const restored = await createRunner({ ...config, plugins: [] }, engine);
  t.after(() => restored.close());
  assert.equal((await restored.health()).status, 'healthy');
  assert.equal(restored.status('interrupted')?.status, 'failed');
});

test('rejects unsafe, incomplete or interrupted archives and frees the reservation', async t => {
  const { submit, runner, request } = await setup(t);
  const bad = await packTar([
    { header: { name: '../0.raw', type: 'file', size: 2 }, body: '{}' }
  ]);
  const link = await packTar([
    {
      header: { name: '0.mhd', type: 'symlink', linkname: '../target', size: 0 }
    }
  ]);
  for (const bytes of [
    bad,
    link,
    await packTar([]),
    (await input()).subarray(0, 1537)
  ]) {
    assert.equal((await submit('same', pluginId, bytes)).status, 400);
    assert.equal(runner.running(), 0);
    assert.equal(runner.status('same'), undefined);
  }
  assert.equal((await submit('same', pluginId)).status, 202);
  assert.match(await (await request('/logs/same')).text(), /event: finished/);
});

test('streams, disconnects, resumes, cancels and retires one execution', async t => {
  let runs = 0;
  const { submit, runner, request } = await setup(
    t,
    async ({ write, signal }) => {
      runs++;
      write('stdout', 'loading\n');
      await new Promise<void>(resolve =>
        signal.addEventListener('abort', () => resolve(), { once: true })
      );
      write('stderr', 'stopped');
      return 137;
    }
  );
  assert.equal((await submit('one', pluginId)).status, 202);
  const live = (await request('/logs/one')).body!.getReader();
  const event = new TextDecoder().decode((await live.read()).value);
  assert.match(event, /event: stdout/);
  await live.cancel();
  assert.equal(runner.status('one')?.status, 'running');
  assert.equal((await submit('one', pluginId)).status, 202);
  assert.equal((await submit('one', 'b'.repeat(64))).status, 409);
  assert.equal(runs, 1);
  const busy = await submit('two', pluginId);
  assert.equal(busy.status, 429);
  assert.ok(busy.headers.get('retry-after'));
  assert.equal(
    (await request('/result/one', { method: 'DELETE' })).status,
    409
  );
  assert.equal((await request('/cancel/one', { method: 'POST' })).status, 202);
  const replay = await request('/logs/one', {
    headers: { 'Last-Event-ID': event.match(/id: (\d+)/)![1] }
  });
  const text = await replay.text();
  assert.doesNotMatch(text, /loading/);
  assert.match(text, /event: stderr/);
  assert.match(text, /event: cancelled/);
  assert.equal(runner.status('one')?.status, 'cancelled');
  assert.equal(runner.running(), 0);
  assert.equal(
    (await request('/result/one', { method: 'DELETE' })).status,
    204
  );
  assert.equal((await request('/status/one')).status, 404);
  assert.equal((await submit('one', pluginId)).status, 410);
  assert.equal(runs, 1);
});

test('after restart, fails unfinished jobs, keeps completed results and expires them', async t => {
  const { config, engine, runner, submit, request } = await setup(t);
  await submit('done', pluginId);
  assert.match(await (await request('/logs/done')).text(), /event: finished/);
  const root = path.join(config.workDir, config.id);
  await assert.rejects(createRunner(config, engine), /locked/);
  runner.close();
  const db = openJournal(path.join(root, 'runner.sqlite'));
  db.start('orphan', pluginId);
  db.output('orphan', 'stderr', 'before restart');
  db.close();
  const restored = await createRunner(config, engine);
  try {
    assert.equal(restored.status('done')?.status, 'finished');
    assert.equal(restored.status('orphan')?.status, 'failed');
    assert.deepEqual(
      restored.events('orphan', 0).map(e => e.type),
      ['stderr', 'failed']
    );
    await restored.sweep(Date.now() + 3601000);
    assert.equal(restored.status('done'), undefined);
    assert.equal(restored.status('orphan'), undefined);
    assert.equal((await client(restored).submit('done', pluginId)).status, 410);
  } finally {
    restored.close();
  }
});

test('reserves capacity during upload and allows a retry after disconnection', async t => {
  const { runner, submit, request } = await setup(t);
  const bytes = await input();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const pending = runner.submit('upload', pluginId, readable);
  await writer.write(bytes.subarray(0, 513));
  assert.equal((await submit('other', pluginId)).status, 429);
  assert.equal((await submit('upload', pluginId)).status, 409);
  await writer.abort(new Error('Disconnected'));
  assert.equal(await pending, 'invalid');
  assert.equal((await submit('upload', pluginId)).status, 202);
  assert.match(await (await request('/logs/upload')).text(), /event: finished/);
});

test('allows retries after a crash before or after creating the upload directory', async t => {
  const { config, engine, runner, submit } = await setup(t);
  const root = path.join(config.workDir, config.id);
  await fs.mkdir(path.join(root, 'run-unrelated'));
  assert.equal((await submit('unrelated', pluginId)).status, 409);
  runner.close();
  const db = openJournal(path.join(root, 'runner.sqlite'));
  db.upload('reserved');
  db.upload('interrupted');
  db.close();
  await fs.mkdir(path.join(root, 'run-interrupted', 'in'), { recursive: true });
  const restored = await createRunner(config, engine);
  try {
    assert.ok((await fs.stat(path.join(root, 'run-unrelated'))).isDirectory());
    const retry = client(restored);
    for (const id of ['reserved', 'interrupted']) {
      assert.equal(restored.status(id), undefined);
      assert.equal((await retry.submit(id, pluginId)).status, 202);
      const logs = await retry.request('/logs/' + id);
      assert.match(await logs.text(), /event: finished/);
    }
  } finally {
    restored.close();
  }
});
