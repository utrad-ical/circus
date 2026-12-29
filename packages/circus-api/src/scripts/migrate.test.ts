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

test('migration 033 grants Edit for Write or Moderate only and preserves later edits', async t => {
  const { db } = (await modelsPromise).database;
  const groups = db.collection('groups');
  const { up } = await import(
    new URL('./migrations/033-project-permissions.js', import.meta.url).href
  );
  await groups.insertOne({
    groupId: 33,
    writeProjects: ['a'],
    moderateProjects: ['b'],
    addSeriesProjects: ['c']
  });
  t.after(async () => {
    await groups.deleteOne({ groupId: 33 });
  });
  await up(db);
  const group = await groups.findOne({ groupId: 33 });
  assert.deepEqual(group!.editProjects.sort(), ['a', 'b']);
  assert.deepEqual(group!.moderateProjects, ['b']);
  assert.ok(!('addSeriesProjects' in group!) && !('writeProjects' in group!));
  await groups.updateOne({ groupId: 33 }, { $set: { editProjects: ['b'] } });
  await up(db);
  assert.deepEqual((await groups.findOne({ groupId: 33 }))!.editProjects, [
    'b'
  ]);
});

test('migration 031 converts each group independently and preserves later edits', async t => {
  const { db } = (await modelsPromise).database;
  await deleteAllCollections(db);
  t.after(() => deleteAllCollections(db));
  const file = new URL(
    './migrations/031-domain-permissions.js',
    import.meta.url
  );
  const { up } = await import(file.href);
  const groups = db.collection('groups');
  await groups.insertMany([
    {
      groupId: 1,
      domains: ['a'],
      privileges: ['manageServer', 'createProject', 'deleteProject']
    },
    { groupId: 2, domains: ['b'], privileges: ['downloadVolume'] }
  ]);
  await up(db);
  const admin = await groups.findOne({ groupId: 1 });
  assert.deepEqual(admin?.privileges, [
    'manageServer',
    'issueAccessToken',
    'publishMyList'
  ]);
  assert.deepEqual(admin?.writeDomains, ['a']);
  assert.deepEqual(admin?.downloadVolumeDomains, []);
  assert.deepEqual(admin?.deleteDomains, []);
  const member = await groups.findOne({ groupId: 2 });
  assert.deepEqual(member?.privileges, ['issueAccessToken', 'publishMyList']);
  assert.deepEqual(member?.downloadVolumeDomains, ['b']);
  await groups.updateOne(
    { groupId: 2 },
    { $set: { privileges: [], writeDomains: [] } }
  );
  const saved = await groups.find().toArray();
  await up(db);
  assert.deepEqual(await groups.find().toArray(), saved);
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

test('migration 029 rebuilds case domains from all revisions and can resume', async t => {
  const { db } = (await modelsPromise).database;
  await deleteAllCollections(db);
  t.after(() => deleteAllCollections(db));
  const file = new URL('./migrations/029-case-domains.js', import.meta.url);
  const { up } = await import(file.href);
  const cases = db.collection('clinicalCases');
  const revision = (...uids: string[]) => ({
    series: uids.map(seriesUid => ({ seriesUid }))
  });
  await db.collection('series').insertMany([
    { seriesUid: '1', domain: 'a' },
    { seriesUid: '2', domain: 'b' }
  ]);
  const revisions = [revision('1', '2'), revision('2')];
  await cases.insertMany([
    { caseId: 'stale', revisions, domains: ['b', 'obsolete'] },
    { caseId: 'correct', revisions, domains: ['b', 'a'] },
    { caseId: 'unresolved', revisions: [revision('1', '3')], domains: ['a'] }
  ]);
  await assert.rejects(up(db), /case unresolved/);
  await db.collection('series').insertOne({ seriesUid: '3', domain: 'b' });
  await up(db);
  await up(db);
  const getCase = (caseId: string) =>
    cases.findOne({ caseId }, { projection: { _id: 0 } });
  assert.deepEqual(await getCase('stale'), {
    caseId: 'stale',
    revisions,
    domains: ['a', 'b']
  });
  assert.deepEqual((await getCase('correct'))?.domains, ['b', 'a']);
  assert.deepEqual((await getCase('unresolved'))?.domains, ['a', 'b']);
});
