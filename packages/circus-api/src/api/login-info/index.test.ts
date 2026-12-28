import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import type { ApiTest } from '../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../test/util-routes.ts';
import type { TestHttpClient } from '../../test/util-http.ts';

let apiTest: ApiTest, client: TestHttpClient;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  client = apiTest.clients.bob;
});
after(async () => await apiTest.tearDown());

test('short', async () => {
  const res = await client.get('api/login-info');
  assert.deepEqual(res.data, {
    userEmail: 'bob@example.com',
    loginId: 'bob'
  });
});

test('full', async () => {
  const res = await client.get('api/login-info/full');
  assert.partialDeepStrictEqual(res.data, {
    userEmail: 'bob@example.com',
    loginId: 'bob',
    description: 'Bob'
  });
  assert.deepEqual(res.data.sharingGroups, [
    { groupId: 2, groupName: 'powerUser' }
  ]);
  assert.equal(res.data.myLists.length, 4);
  assert.deepEqual(
    res.data.sharedMyLists.map((l: any) => l.owner),
    ['dave@example.com']
  );
});

test('combines domain permissions and returns only a writable default', async () => {
  const params = apiTest.database.db.collection('serverParams');
  await params.updateOne(
    { key: 'defaultDomain' },
    { $set: { value: 'sirius.org' } }
  );
  const full = 'api/login-info/full';
  const { data } = await apiTest.clients.dave.get(full);
  assert.deepEqual(data.writeDomains, ['sirius.org', 'vega.org', 'altair.org']);
  assert.deepEqual(data.deleteDomains, ['sirius.org', 'vega.org']);
  assert.equal(data.defaultDomain, 'sirius.org');
  const readOnly = (await apiTest.clients.frank.get(full)).data;
  assert.ok(readOnly.domains.includes('sirius.org'));
  assert.deepEqual(readOnly.writeDomains, []);
  assert.equal(readOnly.defaultDomain, null);
});

test('admins can choose other groups without becoming members or listing their own lists twice', async () => {
  const { data } = await apiTest.clients.dave.get('api/login-info/full');
  assert.ok(
    data.sharingGroups.some((g: { groupId: number }) => g.groupId === 2)
  );
  assert.ok(!data.groups.includes('powerUser'));
  assert.deepEqual(data.sharedMyLists, []);
});

test('full: my lists shared with a group', async () => {
  // Shares Dave's case list with the group of Bob (2)
  // (instead of Bob himself)
  await apiTest.database.db
    .collection('myLists')
    .updateOne(
      { myListId: '01ezab6xqfac7hvm5s09yw1g1j' },
      { $set: { editors: [{ type: 'group', groupId: 2 }] } }
    );
  const res = await client.get('api/login-info/full');
  assert.ok(
    res.data.sharedMyLists.some(
      (l: any) => l.sharedMyList.myListId === '01ezab6xqfac7hvm5s09yw1g1j'
    )
  );
});
