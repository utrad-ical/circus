import assert from 'node:assert/strict';
import { test, before, after, beforeEach } from 'node:test';
import type { ApiTest } from '../../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../../test/util-routes.ts';
import { setUpMongoFixture } from '../../../test/util-mongo.ts';
import type { TestHttpClient } from '../../../test/util-http.ts';

let apiTest: ApiTest, client: TestHttpClient;
const domains = ['default', 'sirius.org', 'vega.org', 'altair.org'];
const url = 'api/admin/server-params';
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  client = apiTest.clients.alice;
});
after(async () => await apiTest.tearDown());

beforeEach(async () => {
  await setUpMongoFixture(apiTest.database.db, ['serverParams']);
});

test('returns parameters', async () => {
  const res = await client.get('api/admin/server-params');
  assert.deepEqual(res.data, {
    foo: 'bar',
    color: ['green', 'black', 'blue'],
    domains,
    defaultDomain: 'default'
  });
});

test('returns one parameter', async () => {
  const res = await client.get('api/admin/server-params/color');
  assert.deepEqual(res.data, ['green', 'black', 'blue']);
});

test('updates one parameter', async () => {
  const res = await client.request({
    url: 'api/admin/server-params/color',
    method: 'put',
    data: ['orange']
  });
  assert.equal(res.status, 204);
  const res2 = await client.get('api/admin/server-params');
  assert.deepEqual(res2.data.color, ['orange']);
});

test('updates several server parameters at once', async () => {
  const res = await client.request({
    url: 'api/admin/server-params',
    method: 'put',
    data: { foo: 'buz', price: 1980 }
  });
  assert.equal(res.status, 204);
  const res2 = await client.get('api/admin/server-params');
  assert.deepEqual(res2.data, {
    foo: 'buz',
    color: ['green', 'black', 'blue'],
    domains,
    defaultDomain: 'default',
    price: 1980
  });
});

test('rejects renaming a domain containing series and leaves other settings intact', async () => {
  const res = await client.put(url, {
    foo: 'changed',
    domains: domains.map(d => (d === 'vega.org' ? 'new.org' : d))
  });
  assert.equal(res.status, 400);
  assert.deepEqual(res.data.issues[0].path, ['domains']);
  assert.match(res.data.issues[0].message, /series/i);
  const saved = (await client.get(url)).data;
  assert.equal(saved.foo, 'bar');
  assert.deepEqual(saved.domains, domains);
});

test('rejects removing a domain assigned only to a group', async t => {
  const db = apiTest.database.db;
  t.after(() => setUpMongoFixture(db, ['groups']));
  assert.equal(
    (await client.put(url + '/domains', [...domains, 'group-only'])).status,
    204
  );
  const group = await client.patch('api/admin/groups/1', {
    domains: ['sirius.org', 'group-only']
  });
  assert.equal(group.status, 204);
  const res = await client.put(url + '/domains', domains);
  assert.equal(res.status, 400);
  assert.match(res.data.issues[0].message, /group/i);
});

test('validates the default against the final domain list', async () => {
  const remaining = domains.filter(d => d !== 'default');
  assert.equal((await client.put(url + '/domains', remaining)).status, 400);
  const invalid = await client.put(url, { defaultDomain: 'unknown' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.data.issues[0].path, ['defaultDomain']);
  const res = await client.put(url, {
    defaultDomain: 'new.org',
    domains: [...remaining, 'new.org']
  });
  assert.equal(res.status, 204);
  assert.equal((await client.get(url + '/defaultDomain')).data, 'new.org');
});
