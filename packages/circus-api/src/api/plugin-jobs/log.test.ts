import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setUpAppForRoutesTest, type ApiTest } from '../../test/util-routes.ts';

let api: ApiTest;
const jobId = randomUUID();
const url = 'api/plugin-jobs/' + jobId + '/log';
const dir = path.join(
  import.meta.dirname,
  '../../../test/plugin-results',
  jobId
);
const file = path.join(dir, 'job-log.jsonl');

before(async () => {
  api = await setUpAppForRoutesTest();
  const jobs = api.database.db.collection('pluginJobs');
  const job = await jobs.findOne(
    { jobId: '01dxgwv3k0medrvhdag4mpw9wa' },
    { projection: { _id: 0 } }
  );
  assert.ok(job);
  await jobs.insertOne({ ...job, jobId });
  await fs.mkdir(dir, { recursive: true });
});
after(async () => {
  await api.tearDown();
  await fs.rm(dir, { recursive: true, force: true });
});

test('requires read access to the plug-in and its series for log streams', async () => {
  for (const user of [api.clients.guest, api.clients.bob]) {
    assert.equal((await user.get(url)).status, 403);
  }
  assert.equal(
    (await api.clients.alice.get(url, { headers: { 'Last-Event-ID': '-1' } }))
      .status,
    400
  );
});

test('returns legacy text and closes streams with no saved log', async () => {
  assert.match((await api.clients.alice.get(url)).data, /event: finish/);
  await fs.writeFile(path.join(dir, 'plugin-log.txt'), 'old\nlog\n');
  const res = await api.clients.alice.get(url);
  assert.match(res.data, /event: legacy/);
  assert.ok(res.data.includes(JSON.stringify('old\nlog\n')));
});

test('follows an append across a partial line and resumes after complete UTF-8 records', async () => {
  const jobs = api.database.db.collection('pluginJobs');
  await jobs.updateOne({ jobId }, { $set: { status: 'processing' } });
  const first =
    JSON.stringify({
      type: 'manager',
      message: '開始',
      timestamp: new Date().toISOString()
    }) + '\n';
  const second =
    JSON.stringify({
      id: 1,
      type: 'stderr',
      message: 'last\n',
      timestamp: new Date().toISOString()
    }) + '\n';
  await fs.writeFile(file, first + second.slice(0, 10));
  const res = await api.clients.alice.get(url, { responseType: 'stream' });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type')!, /text\/event-stream/);
  let events = '';
  let appended = false;
  for await (const chunk of res.data.setEncoding('utf8')) {
    events += chunk;
    if (events.includes('開始') && !appended && events.endsWith('\n\n')) {
      appended = true;
      await fs.appendFile(file, second.slice(10));
      await jobs.updateOne({ jobId }, { $set: { status: 'failed' } });
    }
  }
  const cursor = String(Buffer.byteLength(first));
  assert.ok(events.includes('id: ' + cursor + '\n'));
  assert.equal(events.split('last').length, 2);
  assert.match(events, /event: finish\ndata: failed/);
  const replay = await api.clients.alice.get(url, {
    headers: { 'Last-Event-ID': cursor }
  });
  assert.doesNotMatch(replay.data, /開始|legacy/);
  assert.match(replay.data, /last/);
});
