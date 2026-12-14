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
