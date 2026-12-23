import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createNullLogger } from '@utrad-ical/circus-lib';
import {
  type AutoRuleCreate,
  autoRunUser,
  defaultAutoRunSettings,
  unrestrictedTime
} from '@utrad-ical/circus-api-schema';
import { scan, withinTime, type AutoRunDeps } from '../../../auto-run/scan.ts';
import createValidator from '../../../createValidator.ts';
import createTransactionManager from '../../../createTransactionManager.ts';
import { makeModels } from '../../../db/createModels.ts';
import {
  setUpAppForRoutesTest,
  type ApiTest
} from '../../../test/util-routes.ts';

type Rule = AutoRuleCreate & { ruleId: string };
let app: ApiTest, deps: AutoRunDeps, rule: Rule;
const rulesUrl = 'api/admin/auto-run-rules';
const url = 'api/admin/auto-run';
const now = new Date();
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const settings = (...rules: Rule[]) => ({
  ...defaultAutoRunSettings(),
  enabled: true,
  rules
});

before(async () => {
  app = await setUpAppForRoutesTest();
  const { database } = app;
  const validator = await createValidator(undefined);
  deps = {
    database,
    models: makeModels(database, validator),
    transactionManager: await createTransactionManager(
      {},
      { database, validator }
    ),
    logger: createNullLogger(),
    jobManager: app.jobManager,
    seriesOrientationResolver: async (_, start, end) => ({
      start,
      end,
      delta: 1
    })
  };
  const file = new URL(
    '../../../scripts/migrations/030-auto-run.js',
    import.meta.url
  );
  const { up } = await import(file.href);
  await up(database.db);
  await up(database.db);
});

after(async () => {
  await deps.models.autoRunRule.deleteMany({});
  await app.tearDown();
});

beforeEach(async () => {
  const { models } = deps;
  await models.autoRunRule.deleteMany({});
  await models.serverParam.deleteOne({ key: 'autoRun' });
  await models.pluginJob.deleteMany({});
  const [plugin] = await models.plugin.findAll();
  rule = {
    ruleId: '01abcdefghjkmnpqrstvwxyz01',
    name: 'Head',
    enabled: true,
    pluginId: plugin.pluginId,
    priority: 10,
    maxRetries: 0,
    time: unrestrictedTime(),
    filters: ['modality:MR']
  };
  const series = app.database.db.collection('series');
  const base = await series.findOne({}, { projection: { _id: 0 } });
  await series.deleteMany({});
  await series.insertMany(
    ['MR', 'MR', 'CT'].map((modality, i) => ({
      ...base,
      seriesUid: '1.' + i,
      studyUid: '2.3',
      modality,
      images: '1-4,7',
      seriesDate: ago(60),
      domain: 'sirius.org',
      updatedAt: ago(10)
    }))
  );
});

const runConfig = async ({ rules, ...config }: ReturnType<typeof settings>) => {
  const { models } = deps;
  await models.serverParam.upsert('autoRun', { value: config });
  const { updatedAt } = await models.serverParam.findById('autoRun');
  for (const entry of rules)
    await models.autoRunRule.upsert(entry.ruleId, entry);
  return scan(
    deps,
    config,
    { updatedAt, rules: await models.autoRunRule.findAll() },
    () => now
  );
};
const run = (...rules: Rule[]) => runConfig(settings(...rules));

test('overnight windows use the start weekday and the end is exclusive', () => {
  const time = { enabled: true, weekdays: [5], start: '22:00', end: '06:00' };
  const friday = new Date(2026, 11, 25, 22);
  const saturday = new Date(2026, 11, 26, 5, 59);
  assert.ok(withinTime(time, friday));
  assert.ok(withinTime(time, saturday));
  saturday.setHours(6, 0);
  assert.ok(!withinTime(time, saturday));
  assert.ok(withinTime(unrestrictedTime(), saturday));
  assert.ok(withinTime({ ...time, start: '00:00', end: '00:00' }, friday));
});

test('global settings are independent of rules and protected from bulk parameter updates', async () => {
  const { alice, bob } = app.clients;
  const { data: current } = await alice.get(url);
  assert.equal(current.settings.enabled, false);
  assert.equal(current.updatedAt, null);
  assert.equal((await bob.get(url)).status, 403);
  const data = {
    updatedAt: null,
    settings: { ...current.settings, waitMinutes: 8 }
  };
  assert.equal((await bob.request({ method: 'put', url, data })).status, 403);
  const save = () => alice.request({ method: 'put', url, data });
  assert.equal((await save()).status, 200);
  assert.equal((await save()).status, 409);
  const params = 'api/admin/server-params';
  assert.equal((await alice.get(params)).data.autoRun, undefined);
  assert.equal(
    (
      await alice.request({
        method: 'put',
        url: params,
        data: { autoRun: {} }
      })
    ).status,
    400
  );
  assert.equal(
    (
      await alice.request({
        method: 'put',
        url: params + '/autoRun',
        data: {}
      })
    ).status,
    400
  );
  assert.equal((await alice.get(url)).data.settings.waitMinutes, 8);
});

test('assigns rule IDs on the server and checks edits per rule', async () => {
  const { alice, bob } = app.clients;
  const { ruleId, ...data } = rule;
  const post = (data: object) =>
    alice.request({ method: 'post', url: rulesUrl, data });
  assert.equal((await bob.get(rulesUrl)).status, 403);
  assert.equal(
    (await bob.request({ method: 'post', url: rulesUrl, data })).status,
    403
  );
  assert.equal((await post({ ...data, ruleId })).status, 400);
  assert.equal((await post({ ...data, maxRetries: 3 })).status, 400);
  const a = await post({ ...data, maxRetries: 2 });
  assert.equal(a.status, 201);
  assert.match(a.data.ruleId, /^[0-7][0-9a-hjkmnp-tv-z]{25}$/);
  const b = await post({ ...data, name: 'Another' });
  assert.notEqual(a.data.ruleId, b.data.ruleId);
  const first = rulesUrl + '/' + a.data.ruleId;
  const second = rulesUrl + '/' + b.data.ruleId;
  const before = (await alice.get(first)).data;
  const other = (await alice.get(second)).data;
  const patch = () =>
    alice.request({
      method: 'patch',
      url: first,
      data: { updatedAt: before.updatedAt, name: 'Edited' }
    });
  assert.equal((await patch()).status, 204);
  assert.equal((await patch()).status, 409);
  const after = (await alice.get(first)).data;
  assert.equal(after.createdAt, before.createdAt);
  assert.equal(after.name, 'Edited');
  assert.equal(after.ruleId, before.ruleId);
  assert.deepEqual((await alice.get(second)).data, other);
  assert.equal((await alice.get(url)).data.updatedAt, null);
  assert.equal((await alice.get(rulesUrl)).data.totalItems, 2);
  const remove = (updatedAt: string) =>
    alice.request({ method: 'delete', url: first, data: { updatedAt } });
  assert.equal((await remove(before.updatedAt)).status, 409);
  assert.equal((await remove(after.updatedAt)).status, 204);
  assert.equal((await alice.get(first)).status, 404);
  assert.equal((await alice.get(rulesUrl)).data.totalItems, 1);
});

test('previews an unsaved rule without creating jobs or rules', async () => {
  const { alice, bob } = app.clients;
  const previewUrl = url + '/preview';
  const { ruleId, ...fields } = rule;
  const draft = {
    settings: defaultAutoRunSettings(),
    rule: { ...fields, enabled: false }
  };
  assert.equal(
    (await bob.request({ method: 'post', url: previewUrl, data: draft }))
      .status,
    403
  );
  const preview = () =>
    alice.request({ method: 'post', url: previewUrl, data: draft });
  assert.equal((await preview()).data.eligible, 2);
  assert.equal((await deps.models.pluginJob.findAll()).length, 0);
  assert.equal((await deps.models.autoRunRule.findAll()).length, 0);
  assert.equal((await run({ ...rule, ruleId })).eligible, 2);
  assert.equal((await preview()).data.eligible, 2);
  const existing = await alice.request({
    method: 'post',
    url: previewUrl,
    data: { ...draft, ruleId }
  });
  assert.equal(existing.data.eligible, 0);
  draft.rule.filters = ['patientName:test'];
  assert.equal((await preview()).status, 400);
});

test('requires both time restrictions and applies acquisition age at registration', async () => {
  const closed = {
    ...unrestrictedTime(),
    enabled: true,
    weekdays: [(now.getDay() + 1) % 7]
  };
  const config = settings(rule);
  for (const s of [
    { ...config, time: closed },
    { ...config, enabled: false },
    settings({ ...rule, enabled: false }),
    settings({ ...rule, time: closed })
  ]) {
    assert.equal((await runConfig(s)).eligible, 0);
  }
  const series = app.database.db.collection('series');
  await series.updateOne(
    { seriesUid: '1.0' },
    { $set: { seriesDate: ago(1500) } }
  );
  await series.updateOne(
    { seriesUid: '1.1' },
    { $set: { updatedAt: ago(121) } }
  );
  assert.equal((await run(rule)).eligible, 0);
  const preview = await scan(
    deps,
    config,
    { previewDomains: [], rule },
    () => now
  );
  assert.equal(preview.matched, 1);
  assert.equal(preview.eligible, 0);
  assert.deepEqual(preview.samples, []);
});

test('a malformed image range does not block other series in the same scan', async () => {
  await app.database.db
    .collection('series')
    .updateOne(
      { seriesUid: '1.0' },
      { $set: { images: '1-9007199254740993', updatedAt: ago(6) } }
    );
  const result = await run(rule);
  assert.equal(result.eligible, 1);
  const [job] = await deps.models.pluginJob.findAll();
  assert.equal(job.series[0].seriesUid, '1.1');
});

test('checks the plug-in input filters and runner availability again during registration', async t => {
  const plugin = await deps.models.plugin.findById(rule.pluginId);
  await deps.models.plugin.modifyOne(rule.pluginId, {
    inputs: { filters: 'inputImageCount:5' }
  });
  t.after(async () => {
    await app.database.db
      .collection('pluginDefinitions')
      .updateOne({ pluginId: plugin.pluginId }, { $unset: { inputs: '' } });
  });
  assert.equal((await run(rule)).eligible, 0);
  await deps.models.plugin.modifyOne(rule.pluginId, {
    inputs: { filters: 'inputImageCount:4' }
  });
  const spy = t.mock.method(deps.jobManager, 'canRegister', () => false);
  assert.equal((await run(rule)).eligible, 0);
  spy.mock.restore();
  assert.equal((await run(rule)).eligible, 2);
});

test('waits for the whole study, requires unique secondary matches in the same domain and allows reuse', async () => {
  rule.filters.push('modality:CT');
  const series = app.database.db.collection('series');
  const base = await series.findOne(
    { seriesUid: '1.2' },
    { projection: { _id: 0 } }
  );
  await series.insertOne({
    ...base,
    seriesUid: '1.3',
    modality: 'CR',
    updatedAt: ago(1)
  });
  assert.equal((await run(rule)).reasons['Waiting for study'], 2);
  await series.updateOne(
    { seriesUid: '1.3' },
    { $set: { modality: 'CT', updatedAt: ago(10) } }
  );
  assert.equal((await run(rule)).reasons['Multiple matches for Series #1'], 2);
  await series.updateOne(
    { seriesUid: '1.3' },
    { $set: { domain: 'other', updatedAt: ago(1) } }
  );
  assert.equal((await run(rule)).eligible, 2);
  const jobs = await deps.models.pluginJob.findAll();
  assert.deepEqual(jobs.map(j => j.series[0].seriesUid).sort(), ['1.0', '1.1']);
  for (const job of jobs) {
    assert.equal(job.userEmail, autoRunUser);
    assert.equal(job.priority, 10);
    assert.equal(job.series[1].seriesUid, '1.2');
    assert.equal(job.series[1].partialVolumeDescriptor.end, 4);
  }
});

test('manual jobs and other rules are independent, but attempts for one rule never overlap', async () => {
  const jobs = app.database.db.collection('pluginJobs');
  assert.equal((await run(rule)).eligible, 2);
  await jobs.updateMany(
    {},
    { $unset: { autoRun: '' }, $set: { userEmail: 'manual@example.test' } }
  );
  const two = { ...rule, ruleId: '01abcdefghjkmnpqrstvwxyz02' };
  assert.equal((await run(rule, two)).eligible, 4);
  assert.equal((await run(rule, two)).eligible, 0);
  await jobs.updateMany(
    { 'autoRun.ruleId': two.ruleId },
    { $set: { status: 'cancelled' } }
  );
  assert.equal((await run({ ...two, maxRetries: 2 })).eligible, 0);
});

test('retries only confirmed failures with unchanged input ranges and a remaining attempt', async () => {
  const jobs = app.database.db.collection('pluginJobs');
  rule.maxRetries = 1;
  assert.equal((await run(rule)).eligible, 2);
  await jobs.updateMany({}, { $set: { status: 'failed' } });
  assert.equal((await run(rule)).eligible, 0);
  await jobs.updateMany({}, { $set: { 'autoRun.retryable': true } });
  await app.database.db
    .collection('series')
    .updateOne({ seriesUid: '1.1' }, { $set: { images: '1-5' } });
  assert.equal((await run(rule)).eligible, 1);
  assert.equal(await jobs.countDocuments({ 'autoRun.attempt': 2 }), 1);
  await jobs.updateMany(
    {},
    { $set: { status: 'failed', 'autoRun.retryable': true } }
  );
  assert.equal((await run(rule)).eligible, 0);
});
