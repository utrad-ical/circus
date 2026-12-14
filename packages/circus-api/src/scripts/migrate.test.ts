import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { test, mock } from 'node:test';
import { adminCliMongoConfig, runAdminCli } from '../test/util-admin-cli.ts';
import { deleteAllCollections, usingModels } from '../test/util-mongo.ts';
import { command } from './migrate.ts';

const modelsPromise = usingModels();

test('migrates an empty database', async () => {
  const { database, models } = await modelsPromise;
  const { db } = database;
  await deleteAllCollections(db);
  const commandFunc = await command(null, { database, models });
  const spy1 = mock.method(console, 'log', () => {});
  await commandFunc();
  assert.ok(
    spy1.mock.calls
      .map(c => c.arguments)
      .some((item: unknown) => isDeepStrictEqual(item, ['Current Revision: 0']))
  );
  assert.ok(
    spy1.mock.calls
      .map(c => c.arguments)
      .some((item: unknown) =>
        isDeepStrictEqual(item, ['The database is now up to date.'])
      )
  );

  // Shows 'up to date' message on second run
  const spy2 = mock.method(console, 'log', () => {});
  await commandFunc();
  assert.ok(
    spy2.mock.calls
      .map(c => c.arguments)
      .some((item: unknown) => isDeepStrictEqual(item, ['Already up to date.']))
  );
});

test('reports a failed migration without recording the new revision', async t => {
  const { db } = (await modelsPromise).database;
  await deleteAllCollections(db);
  t.after(() => deleteAllCollections(db));
  await db.collection('migration').insertOne({ revision: 25 });
  await db.collection('users').insertOne({
    userEmail: 'broken@example.test',
    myLists: {} // Migration 026 expects an iterable.
  });

  const configPath = await adminCliMongoConfig(t);
  const result = await runAdminCli(['db', 'migrate'], configPath);
  assert.equal(result.code, 1, result.stderr);
  assert.match(result.stderr, /Migration 026-move-my-lists\.js failed\./);
  assert.doesNotMatch(result.stdout, /The database is now up to date/);
  const recorded = await db.collection('migration').findOne();
  assert.equal(recorded?.revision, 25);
});

test('migration 028 removes runConfiguration and indexes jobs idempotently', async t => {
  const { db } = (await modelsPromise).database;
  await deleteAllCollections(db);
  t.after(() => deleteAllCollections(db));
  const definitions = db.collection('pluginDefinitions');
  const jobs = db.collection('pluginJobs');
  await definitions.insertOne({
    pluginId: 'old',
    runConfiguration: { gpus: 'all', timeout: 900 }
  });
  const file = new URL(
    './migrations/028-external-job-runner.js',
    import.meta.url
  );
  const { up } = await import(file.href);
  await up(db);
  await up(db);
  const projection = { _id: 0 };
  assert.deepEqual(await definitions.findOne({}, { projection }), {
    pluginId: 'old'
  });
  assert.ok(
    (await jobs.indexes()).some(index =>
      isDeepStrictEqual(index.key, {
        status: 1,
        priority: -1,
        createdAt: 1,
        _id: 1
      })
    )
  );
});
