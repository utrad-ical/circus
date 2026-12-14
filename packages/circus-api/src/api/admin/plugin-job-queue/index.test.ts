import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import type { ApiTest } from '../../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../../test/util-routes.ts';
import type { TestHttpClient } from '../../../test/util-http.ts';

let apiTest: ApiTest, client: TestHttpClient;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  client = apiTest.clients.alice;
});
after(async () => await apiTest.tearDown());

test('returns the current queue list', async () => {
  const res = await client.get('api/admin/plugin-job-queue');
  assert.equal(res.status, 200);
  assert.equal(res.data.items.length, 1);
});

test('returns a filtered queue list', async () => {
  const res = await client.get('api/admin/plugin-job-queue?state=processing');
  assert.equal(res.status, 200);
  assert.equal(res.data.items.length, 0);
});

test('returns the requested page', async () => {
  const res = await client.get('api/admin/plugin-job-queue?limit=1&page=2');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { items: [], page: 2, totalItems: 1 });
});

test('orders waiting jobs by priority', async () => {
  const jobs = apiTest.database.db.collection('pluginJobs');
  const original = await jobs.findOne(
    { status: 'in_queue' },
    { projection: { _id: 0 } }
  );
  assert.ok(original);
  await jobs.insertOne({ ...original, jobId: 'urgent', priority: 10 });
  const res = await client.get('api/admin/plugin-job-queue?state=wait');
  assert.equal(res.data.totalItems, 2);
  assert.equal(res.data.items[0].jobId, 'urgent');
});

test('only server administrators can operate on the global queue', async () => {
  const url = 'api/admin/plugin-job-queue/01gr80z2v58f9jytq60snybgfa';
  assert.equal(
    (await apiTest.clients.bob.patch(url, { priority: 10 })).status,
    403
  );
  assert.equal(
    (await apiTest.clients.bob.patch(url, { abandon: true })).status,
    403
  );
  assert.equal(
    (await client.patch(url, { priority: 10, status: 'cancelled' })).status,
    400
  );
  assert.equal((await client.patch(url, { priority: 10 })).status, 204);
  const queue = await client.get('api/admin/plugin-job-queue');
  const job = queue.data.items.find((job: { jobId: string }) =>
    url.endsWith(job.jobId)
  );
  assert.equal(job.priority, 10);
  assert.equal(job.waitingReason, 'missing');
  assert.equal((await client.patch(url, { abandon: true })).status, 422);
  assert.equal((await client.patch(url, { status: 'cancelled' })).status, 204);
  assert.equal((await client.patch(url, { priority: 0 })).status, 422);
});

test('forwards a server administrator’s stop-tracking request', async t => {
  const url = 'api/admin/plugin-job-queue/urgent';
  const abandon = t.mock.method(
    apiTest.jobManager,
    'abandon',
    async () => true
  );
  assert.equal((await client.patch(url, { abandon: true })).status, 204);
  assert.deepEqual(abandon.mock.calls[0].arguments, ['urgent']);
});
