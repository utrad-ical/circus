import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { once, EventEmitter } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { createNullLogger } from '@utrad-ical/circus-lib';
import {
  jobLogEntry,
  type ManagedJob
} from '@utrad-ical/circus-api-schema/job-manager';
import { connectMongo } from '../test/util-mongo.ts';
import { createRunner } from '../../../circus-job-runner/src/runner.ts';
import { createApp } from '../../../circus-job-runner/src/app.ts';
import { runnerConfig } from '../../../circus-job-runner/src/config.ts';
import type { Engine } from '../../../circus-job-runner/src/docker.ts';
import { input } from '../../../circus-job-runner/src/testHelper.ts';
import { createJobManager } from './createJobManager.ts';

const autoRun = {
  ruleId: 'test',
  ruleName: 'Test',
  primarySeriesUid: '1.2',
  attempt: 1
};
const a = 'a'.repeat(64);
const b = 'b'.repeat(64);
const c = 'c'.repeat(64);

const until = async (check: () => unknown, message: string) => {
  for (let n = 0; n < 250; n++) {
    if (await check()) return;
    await sleep(15);
  }
  assert.fail('Timed out: ' + message);
};

const job = (jobId: string, pluginId = a, priority = 0): ManagedJob => {
  const now = new Date();
  return {
    jobId,
    pluginId,
    priority,
    userEmail: 'test@example.com',
    series: [
      {
        seriesUid: '1.2',
        partialVolumeDescriptor: { start: 1, end: 3, delta: 1 }
      }
    ],
    status: 'in_queue',
    feedbacks: [],
    results: null,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
    createdAt: now,
    updatedAt: now
  };
};

type Intercept = (
  req: Request,
  send: () => Promise<Response>
) => Promise<Response>;
const setup = async (t: TestContext) => {
  const database = await connectMongo();
  const { db } = database;
  const jobs = db.collection<ManagedJob>('pluginJobs');
  await jobs.deleteMany({});
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'circus-manager-'));
  const pluginResultsPath = path.join(workDir, 'results');
  const configs: {
    id: string;
    endpoint: string;
    token: string;
    maxConcurrency: number;
  }[] = [];
  const cleanup: (() => Promise<void>)[] = [];
  const managers: ReturnType<typeof createJobManager>[] = [];
  t.after(async () => {
    for (const manager of managers) await manager.stop();
    for (const close of cleanup) await close();
    await database.dispose();
    await fs.rm(workDir, { recursive: true, force: true });
  });
  const requests: string[] = [];
  const started: string[] = [];

  const host = async (id: string, images: string[], maxConcurrency = 1) => {
    const config = runnerConfig.parse({
      id,
      workDir,
      plugins: images.map(image => ({ image }))
    });
    const engine: Engine = {
      ping: async () => {},
      cleanup: async () => {},
      displays: async () => null,
      inspect: async image => ({
        pluginId: image,
        manifest: { pluginName: 'Test', version: '1.0.0' }
      }),
      run: async ({ requestId, write }) => {
        write('stdout', 'line 1\nline 2');
        write('stderr', '経過');
        const dir = path.join(workDir, id, 'run-' + requestId, 'out');
        await fs.mkdir(path.join(dir, 'nested'));
        await fs.writeFile(path.join(dir, 'nested', 'mask.raw'), 'mask');
        await fs.writeFile(path.join(dir, 'results.json'), '{"value":42}');
        return 0;
      }
    };
    const runner = await createRunner(config, {
      ...engine,
      run: async j => {
        started.push(id);
        return engine.run(j);
      }
    });
    const token = 'test-only-token';
    const app = createApp(runner, token);
    const network: { intercept: Intercept } = {
      intercept: async (_, send) => send()
    };
    let handling = 0;
    const server = serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async req => {
        requests.push(req.method + ' ' + new URL(req.url).pathname);
        handling++;
        try {
          return await network.intercept(req, async () => app.fetch(req));
        } finally {
          handling--;
        }
      }
    });
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    configs.push({
      id,
      endpoint: 'http://127.0.0.1:' + addr.port,
      token,
      maxConcurrency
    });
    cleanup.push(async () => {
      server.close();
      if ('closeAllConnections' in server) server.closeAllConnections();
      await until(() => !handling && !runner.running(), 'runner idle');
      runner.close();
    });
    return { engine, runner, network };
  };
  const bytes = await input();
  const dumper = {
    dump: () => ({
      stream: new Response(bytes).body!,
      events: new EventEmitter()
    })
  };
  const manager = (overrides = {}) => {
    const service = createJobManager(
      { runners: configs, ...overrides },
      {
        db,
        pluginResultsPath,
        dicomVoxelDumper: dumper,
        logger: createNullLogger()
      }
    );
    managers.push(service);
    return service;
  };
  const get = async (jobId: string) => (await jobs.findOne({ jobId }))!;
  const waitFor = async (id: string, status: ManagedJob['status']) => {
    await until(
      async () => (await get(id)).status === status,
      id + ' ' + status
    );
    return get(id);
  };
  const log = async (id: string) =>
    (
      await fs.readFile(
        path.join(pluginResultsPath, id, 'job-log.jsonl'),
        'utf8'
      )
    )
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(s => jobLogEntry.parse(JSON.parse(s)));
  return {
    db,
    cleanup,
    jobs,
    get,
    waitFor,
    log,
    host,
    configs,
    manager,
    dumper,
    started,
    requests,
    pluginResultsPath
  };
};

test('streams inputs and logs over HTTP, validates nested results and acknowledges storage', async t => {
  const f = await setup(t);
  await f.host('first', [a]);
  const m = f.manager();
  await f.jobs.insertOne(job('ok'));
  await m.start();
  const done = await f.waitFor('ok', 'finished');
  assert.deepEqual(done.results, { value: 42 });
  assert.equal(
    await fs.readFile(
      path.join(f.pluginResultsPath, 'ok', 'nested', 'mask.raw'),
      'utf8'
    ),
    'mask'
  );
  const id = done.execution!.requestId;
  await until(
    () => f.requests.includes('DELETE /result/' + id),
    'storage acknowledgement'
  );
  assert.deepEqual(
    f.requests.filter(r => !r.endsWith('/health') && !r.endsWith('/plugins')),
    [
      'POST /run',
      'GET /logs/' + id,
      'GET /result/' + id,
      'DELETE /result/' + id
    ]
  );
  const log = await f.log('ok');
  assert.deepEqual(
    log.filter(e => e.type !== 'manager').map(e => e.message),
    ['line 1\nline 2', '経過', null]
  );
  assert.ok(!JSON.stringify(m.runners()).includes('test-only-token'));
});

test('degraded runners can register and execute valid images but do not hide missing ones', async t => {
  const f = await setup(t);
  const { runner } = await f.host('local', [a, a]);
  await f.host('backup', [a]);
  const m = f.manager();
  m.setDisabledRunners(a, ['backup']);
  await f.jobs.insertMany([job('missing', b, 10), job('available', a)]);
  await m.tick();
  const [snapshot] = m.runners();
  assert.equal(snapshot.status, 'degraded');
  assert.equal(snapshot.pluginErrors[0].code, 'duplicate_image');
  assert.equal(m.canRegister(b), false);
  assert.equal(m.waitingReason(b), 'missing');
  assert.equal((await f.get('missing')).status, 'in_queue');
  assert.equal(m.canRegister(a), true);
  assert.equal((await m.loadPlugin(a, async () => {}))?.pluginName, 'Test');
  await f.waitFor('available', 'finished');

  runner.engine.ping = async () => {
    throw new Error('offline');
  };
  await m.refresh();
  assert.equal(m.runners()[0].status, 'unhealthy');
  assert.match(m.runners()[0].error!, /Docker/);
  assert.equal(m.waitingReason(a), 'unavailable');
  assert.equal(m.runners()[0].plugins[0].pluginId, a);
  assert.equal(m.canRegister(b), true);
  assert.equal(m.waitingReason(b), 'unavailable');
  await m.tick();
  assert.equal((await f.get('missing')).status, 'in_queue');
});

test('loads a plug-in from the next matching runner if the first goes offline', async t => {
  const f = await setup(t);
  const first = await f.host('first', [a]);
  await f.host('other', [b]);
  const last = await f.host('last', [a]);
  const m = f.manager();
  await m.refresh();
  first.network.intercept = async () => new Response(null, { status: 503 });
  const manifest = await m.loadPlugin(a, async () =>
    assert.fail('No displays expected')
  );
  assert.equal(manifest?.pluginName, 'Test');
  assert.equal(f.requests.filter(r => r.endsWith('/displays')).length, 2);
  last.network.intercept = first.network.intercept;
  await assert.rejects(
    m.loadPlugin(a, async () => {}),
    /Runner unavailable/
  );
});

test('restores runner exclusions, skips disabled jobs and resumes them when enabled', async t => {
  const f = await setup(t);
  await f.host('first', [a, b]);
  await f.host('second', [a]);
  const definitions = f.db.collection('pluginDefinitions');
  const { insertedId } = await definitions.insertOne({
    pluginId: a,
    disabledRunnerIds: ['first', 'second']
  });
  f.cleanup.push(async () => {
    await definitions.deleteOne({ _id: insertedId });
  });
  const m = f.manager();
  await f.jobs.insertMany([job('waiting', a, 10), job('other', b)]);
  await m.tick();
  assert.equal(m.canRegister(a), true);
  assert.equal(m.waitingReason(a), 'disabled');
  assert.equal((await f.get('waiting')).status, 'in_queue');
  await f.waitFor('other', 'finished');
  m.setDisabledRunners(a, ['first']);
  await m.refresh();
  assert.equal(
    m.runners()[0].plugins.find(p => p.pluginId === a)?.enabled,
    false
  );
  await m.tick();
  m.setDisabledRunners(a, ['first', 'second']);
  assert.equal(
    (await f.waitFor('waiting', 'finished')).execution?.runnerId,
    'second'
  );
  assert.deepEqual(f.started, ['first', 'second']);
});

test('chooses runnable jobs by priority, registration order and runner order', async t => {
  const f = await setup(t);
  await f.host('local', [a]);
  await f.host('other', [a, b]);
  const m = f.manager();
  await f.jobs.insertMany([
    job('low', a, -10),
    job('missing', c, 20),
    job('first', a, 10),
    job('second', b, 10),
    job('third', b, 10)
  ]);
  await Promise.all([m.tick(), m.tick()]);
  assert.deepEqual(
    m.runners().map(r => r.slotJobIds),
    [['first'], ['second']]
  );
  assert.equal((await f.get('first')).execution?.runnerId, 'local');
  assert.equal((await f.get('second')).execution?.runnerId, 'other');
  assert.equal((await f.get('third')).status, 'in_queue');
  assert.equal((await f.get('low')).status, 'in_queue');
  assert.equal(m.waitingReason(c), 'missing');
  assert.equal(m.canRegister(c), false);
  assert.equal(m.waitingReason(b), 'full');
  assert.equal(await m.cancel('low'), true);
  await f.waitFor('low', 'cancelled');
  await f.waitFor('first', 'finished');
  await f.waitFor('second', 'finished');
});

test('recovers an ambiguous POST and interrupted result transfer without another execution', async t => {
  const f = await setup(t);
  const { network } = await f.host('first', [a]);
  // Both transfers outlast the grace period, with data arriving throughout.
  const slowTransfer = (bytes: Uint8Array<ArrayBuffer>) =>
    new ReadableStream<Uint8Array<ArrayBuffer>>({
      async start(controller) {
        controller.enqueue(bytes.subarray(0, 512));
        await sleep(600);
        controller.enqueue(bytes.subarray(512, 1024));
        await sleep(600);
        controller.enqueue(bytes.subarray(1024));
        controller.close();
      }
    });
  const archive = await input();
  f.dumper.dump = () => ({
    events: new EventEmitter(),
    stream: slowTransfer(archive)
  });
  let downloads = 0;
  network.intercept = async (req, send) => {
    const response = await send();
    if (req.method === 'POST') return new Response(null, { status: 503 });
    if (req.method === 'GET' && req.url.includes('/result/') && !downloads++) {
      const bytes = await response.arrayBuffer();
      const stream = slowTransfer(new Uint8Array(bytes.slice(0, -1024)));
      return new Response(stream, {
        headers: { 'Content-Type': 'application/x-tar' }
      });
    }
    return response;
  };
  await f.jobs.insertOne(job('recover'));
  const m = f.manager({ unreachableTimeoutSeconds: 1 });
  await m.tick();
  await until(
    async () => !!(await f.get('recover')).execution?.unreachableSince,
    'ambiguous POST'
  );
  await m.stop();
  const restarted = f.manager({ unreachableTimeoutSeconds: 1 });
  await restarted.tick();
  await until(async () => {
    const ex = (await f.get('recover')).execution;
    return ex?.phase === 'retrieving' && ex.unreachableSince;
  }, 'truncated response');
  // The database can reflect the interruption before the worker has exited.
  // Let the scheduler retry on the next tick if the worker is still active.
  await restarted.start();
  await f.waitFor('recover', 'finished');
  assert.equal(downloads, 2);
  assert.equal(f.requests.filter(r => r === 'POST /run').length, 1);
  assert.equal(f.started.length, 1);
  assert.equal(
    (await f.log('recover')).filter(e => e.type === 'stdout').length,
    1
  );
});

test('restarts during execution, repairs a partial log line and cancels via HTTP', async t => {
  const f = await setup(t);
  const { engine, network } = await f.host('local', [a]);
  engine.run = async ({ write, signal }) => {
    write('stdout', 'running');
    await once(signal, 'abort');
    write('stderr', 'stopped');
    return 137;
  };
  await f.jobs.insertOne(job('stop'));
  const m = f.manager();
  await m.tick();
  await until(
    async () =>
      f.requests.some(r => r.includes('/logs/')) &&
      (await f.log('stop')).some(e => e.type === 'stdout'),
    'live stdout'
  );
  await m.stop();
  const file = path.join(f.pluginResultsPath, 'stop', 'job-log.jsonl');
  await fs.appendFile(file, '{"type":');
  let cursor: string | null = null;
  network.intercept = async (req, send) => {
    if (req.url.includes('/logs/')) cursor = req.headers.get('Last-Event-ID');
    return send();
  };
  const second = f.manager();
  await second.tick();
  await until(() => cursor === '1', 'resubscribe with saved cursor');
  assert.equal(await second.cancel('stop'), true);
  await until(async () => {
    await second.tick();
    return (await f.get('stop')).status === 'cancelled';
  }, 'runner confirmed cancellation');
  assert.deepEqual(
    (await f.log('stop')).filter(e => e.type !== 'manager').map(e => e.type),
    ['stdout', 'stderr', 'cancelled']
  );
  assert.equal(f.started.length, 1);
  assert.equal(f.requests.filter(r => r.includes('/cancel/')).length, 1);
});

test('waits indefinitely when a runner is unreachable or incompatible and honors Retry-After', async t => {
  const f = await setup(t);
  const first = await f.host('local', [a]);
  first.network.intercept = async () => new Response(null, { status: 503 });
  const m = f.manager();
  await f.jobs.insertOne(job('later'));
  await m.tick();
  assert.equal(m.waitingReason(a), 'unavailable');
  assert.ok(m.canRegister(b));
  first.network.intercept = async () =>
    Response.json({
      id: 'local',
      version: 'other',
      status: 'healthy',
      running: 0
    });
  await m.refresh();
  await m.tick();
  assert.equal(m.runners()[0].status, 'incompatible');
  assert.equal(m.runners()[0].version, 'other');
  assert.ok(m.runners()[0].checkedAt);
  assert.match(m.runners()[0].error!, /Expected version/);
  first.network.intercept = async () => new Response(null, { status: 401 });
  await m.refresh();
  assert.equal(m.runners()[0].error, 'Runner authentication failed');
  assert.equal((await f.get('later')).status, 'in_queue');
  assert.equal(f.started.length, 0);
  first.network.intercept = async (req, send) =>
    req.method === 'POST'
      ? new Response(null, { status: 429, headers: { 'Retry-After': '30' } })
      : send();
  await m.refresh();
  await m.tick();
  const waiting = await f.waitFor('later', 'in_queue');
  assert.equal(waiting.execution, undefined);
  assert.equal(m.waitingReason(a), 'full');
  await m.tick();
  assert.equal(f.requests.filter(r => r === 'POST /run').length, 1);
  await m.stop();
  await f.host('cloud', [a]);
  const both = f.manager();
  await both.tick();
  await f.waitFor('later', 'in_queue');
  await both.tick();
  const done = await f.waitFor('later', 'finished');
  assert.equal(done.execution?.runnerId, 'cloud');
});

test('limits uploads separately and releases the CAD slot before result transfer', async t => {
  const f = await setup(t);
  const { network } = await f.host('first', [a], 2);
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  network.intercept = async (req, send) => {
    if (req.method === 'GET' && req.url.includes('/result/')) await gate;
    return send();
  };
  const m = f.manager({ maxConcurrentUploads: 1 });
  await f.jobs.insertMany(['one', 'two', 'three'].map(id => job(id)));
  await m.tick();
  assert.equal(m.waitingReason(a), 'uploadLimit');
  assert.equal((await f.get('two')).status, 'in_queue');
  for (const id of ['one', 'two', 'three']) {
    await until(
      async () => (await f.get(id)).execution?.phase === 'retrieving',
      id + ' retrieving'
    );
    await m.tick();
  }
  release();
  for (const id of ['one', 'two', 'three']) await f.waitFor(id, 'finished');
});

test('keeps an offline execution pinned and allows explicit or timed abandonment', async t => {
  const f = await setup(t);
  const { network } = await f.host('offline', [a], 2);
  network.intercept = async () => new Response(null, { status: 503 });
  await f.host('other', [a]);
  const m = f.manager();
  const offline = (jobId: string, ago: number): ManagedJob => ({
    ...job(jobId),
    autoRun: { ...autoRun, ruleId: jobId },
    status: 'processing',
    execution: {
      runnerId: 'offline',
      requestId: jobId,
      phase: 'running',
      lastContactAt: new Date(Date.now() - ago)
    }
  });
  await f.jobs.insertMany([offline('recent', 3000), offline('old', 601000)]);
  assert.equal(await m.abandon('recent'), false);
  await m.tick();
  assert.equal(
    (await f.waitFor('old', 'failed')).autoRun?.retryable,
    undefined
  );
  await until(
    async () => !!(await f.get('recent')).execution?.unreachableSince,
    'offline'
  );
  assert.equal(await m.abandon('recent'), true);
  assert.match(
    (await f.waitFor('recent', 'failed')).errorMessage!,
    /may still be running/
  );
  assert.equal(f.started.length, 0);
});

test('treats bad results and nonzero exit codes as failures and keeps the logs', async t => {
  const f = await setup(t);
  const { engine } = await f.host('bad', [a]);
  const run = engine.run;
  engine.run = async j => {
    await run(j);
    return 3;
  };
  const m = f.manager();
  await f.jobs.insertOne({ ...job('nonzero'), autoRun });
  await m.tick();
  assert.equal((await f.waitFor('nonzero', 'failed')).autoRun?.retryable, true);
  assert.ok(!f.requests.some(r => r.startsWith('GET /result/')));
  assert.ok((await f.log('nonzero')).some(e => e.type === 'stderr'));
  engine.run = async j => {
    await run(j);
    await fs.writeFile(
      path.join(
        f.pluginResultsPath,
        '..',
        'bad',
        'run-' + j.requestId,
        'out',
        'results.json'
      ),
      '{"results":1}'
    );
    return 0;
  };
  await f.jobs.insertOne(job('invalid'));
  await m.tick();
  const failed = await f.waitFor('invalid', 'failed');
  assert.match(failed.errorMessage!, /results.json/);
  assert.equal(failed.results, null);
  assert.deepEqual(
    await fs.readdir(path.join(f.pluginResultsPath, 'invalid')),
    ['job-log.jsonl']
  );
});

test('does not launch CAD when the input source fails', async t => {
  const f = await setup(t);
  await f.host('local', [a]);
  f.dumper.dump = () => ({
    events: new EventEmitter(),
    stream: new ReadableStream({
      start(controller) {
        controller.error(new Error('DICOM read failed'));
      }
    })
  });
  const m = f.manager();
  await f.jobs.insertOne(job('broken'));
  await m.tick();
  const failed = await f.waitFor('broken', 'failed');
  assert.equal(f.started.length, 0);
  assert.match(failed.errorMessage!, /input/);
});

test('skips a blocked high priority job and uses the next matching runner', async t => {
  const f = await setup(t);
  const { engine } = await f.host('local', [a]);
  await f.host('cloud', [b]);
  let release!: () => void;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const run = engine.run;
  engine.run = async j => {
    await gate;
    return run(j);
  };
  const m = f.manager();
  await f.jobs.insertMany([
    job('local-job', a, 10),
    job('blocked', a, 5),
    job('cloud-job', b, 0)
  ]);
  await m.tick();
  await f.waitFor('cloud-job', 'finished');
  assert.equal((await f.get('blocked')).status, 'in_queue');
  assert.equal((await f.get('local-job')).status, 'processing');
  release();
  await f.waitFor('local-job', 'finished');
});

test('resumes publication after moving results.json but before committing the job', async t => {
  const f = await setup(t);
  const manager = f.manager();
  const dir = path.join(f.pluginResultsPath, 'publishing');
  await fs.mkdir(dir, { recursive: true });
  await fs.mkdir(path.join(f.pluginResultsPath, '.incoming-id'));
  await fs.writeFile(path.join(dir, 'results.json'), '{"score":7}');
  await f.jobs.insertOne({
    ...job('publishing'),
    status: 'processing',
    execution: {
      phase: 'validating',
      runnerId: 'removed',
      requestId: 'id',
      lastContactAt: new Date()
    }
  });
  await manager.tick();
  assert.deepEqual((await f.waitFor('publishing', 'finished')).results, {
    score: 7
  });
  assert.deepEqual(f.requests, []);
});

test('a recovered exit releases capacity even while the last log events are pending', async t => {
  const f = await setup(t);
  const { network } = await f.host('local', [a]);
  const initial = f.manager();
  await f.jobs.insertOne(job('recover-exit'));
  network.intercept = async (req, send) => {
    if (req.url.includes('/logs/')) return new Response(null, { status: 503 });
    return send();
  };
  await initial.tick();
  await until(
    async () => !!(await f.get('recover-exit')).execution?.unreachableSince,
    'SSE interrupted'
  );
  await initial.stop();
  const id = (await f.get('recover-exit')).execution!.requestId;
  const m = f.manager();
  await until(async () => {
    await m.tick();
    return (await f.get('recover-exit')).execution?.phase === 'collectingLogs';
  }, 'CAD exit confirmed by status');
  await f.jobs.insertOne(job('next'));
  network.intercept = async (req, send) =>
    req.url.endsWith('/logs/' + id)
      ? new Response(null, { status: 503 })
      : send();
  await m.tick();
  await f.waitFor('next', 'finished');
  network.intercept = async (_, send) => send();
  await m.tick();
  await f.waitFor('recover-exit', 'finished');
  assert.equal(f.started.length, 2);
});

test('an uncertain cancellation still reserves its runner but permits uploads to others', async t => {
  const f = await setup(t);
  await f.host('first', [a]);
  await f.host('other', [b]);
  const m = f.manager({ maxConcurrentUploads: 1 });
  await f.jobs.insertMany([
    {
      ...job('pending'),
      status: 'processing',
      execution: {
        phase: 'submitting',
        runnerId: 'first',
        requestId: 'pending',
        lastContactAt: new Date(),
        cancelRequested: true
      }
    },
    job('waiting'),
    job('next', b)
  ]);
  await m.tick();
  await f.waitFor('next', 'finished');
  assert.equal((await f.get('waiting')).status, 'in_queue');
  assert.equal((await f.get('pending')).status, 'processing');
  assert.deepEqual(f.started, ['other']);
});
