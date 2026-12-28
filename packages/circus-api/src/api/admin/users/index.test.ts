import assert from 'node:assert/strict';
import { test, before, after, beforeEach, describe } from 'node:test';
import type { ApiTest } from '../../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../../test/util-routes.ts';
import { setUpMongoFixture } from '../../../test/util-mongo.ts';
import type { TestHttpClient } from '../../../test/util-http.ts';

let apiTest: ApiTest, client: TestHttpClient;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  client = apiTest.clients.alice;
});
after(async () => await apiTest.tearDown());

beforeEach(async () => {
  await setUpMongoFixture(apiTest.database.db, ['users']);
});

test('lists users', async () => {
  const res = await client.get('api/admin/users');
  assert.ok(res.data.items instanceof Array);
  assert.equal(
    res.data.items.some((u: any) => u.loginId === 'bob'),
    true
  );
  assert.equal(
    res.data.items.some((u: any) => u.password),
    false
  );
});

test('returns a user without the password', async () => {
  const res = await client.get('api/admin/users/alice@example.com');
  assert.equal(res.data.loginId, 'alice');
  assert.ok(!('password' in res.data));
});

test('returns 404 for a nonexistent user', async () => {
  const res = await client.get('api/admin/users/john@due.com');
  assert.equal(res.status, 404);
});

test('updates a user', async () => {
  await client.request({
    method: 'patch',
    url: 'api/admin/users/alice@example.com',
    data: { loginId: 'anastasia' }
  });
  const res2 = await client.get('api/admin/users/alice@example.com');
  assert.equal(res2.data.loginId, 'anastasia');
});

test('returns 400 for an invalid user update', async () => {
  const res1 = await client.request({
    method: 'patch',
    url: 'api/admin/users/alice@example.com',
    data: { groups: ['this-must-not-be', 'strings'] }
  });
  assert.equal(res1.status, 400);

  const res2 = await client.request({
    method: 'patch',
    url: 'api/admin/users/alice@example.com',
    data: { userEmail: 'alice.new.mail@example.com' }
  });
  assert.equal(res2.status, 400);
  assert.deepEqual(res2.data.issues[0].path, ['userEmail']);
});

test('creates a user', async () => {
  const res = await client.request({
    method: 'post',
    url: 'api/admin/users',
    data: {
      userEmail: 'test@example.com',
      loginId: 'test',
      password: 'test',
      preferences: {
        theme: 'mode_black',
        personalInfoView: true,
        seriesSearchPresets: [],
        caseSearchPresets: [],
        pluginJobSearchPresets: []
      },
      loginEnabled: true,
      description: '',
      groups: [1]
    }
  });
  assert.equal(res.status, 201);
  assert.partialDeepStrictEqual(res.data, { userEmail: 'test@example.com' });
  const res2 = await client.get('api/admin/users/test@example.com');
  assert.equal(res2.data.loginId, 'test');
});

describe('delegated user administration', () => {
  const users = 'api/admin/users';
  const choices = 'api/admin/assignable-groups';
  const account = {
    userEmail: 'new@example.com',
    loginId: 'new',
    password: 'test',
    description: '',
    loginEnabled: true,
    groups: [2]
  };
  let manager: TestHttpClient;

  beforeEach(async () => {
    manager = apiTest.clients.guest;
    const groups = apiTest.database.db.collection('groups');
    await groups.updateOne(
      { groupId: 3 },
      { $set: { privileges: ['manageUsers'] } }
    );
    await groups.updateOne(
      { groupId: 5 },
      { $set: { privileges: ['issueOnetime'] } }
    );
  });
  after(async () => {
    await setUpMongoFixture(apiTest.database.db, ['groups']);
  });

  test('only offers assignable groups and leaves other administration restricted', async () => {
    assert.deepEqual((await manager.get(choices)).data, [
      { groupId: 2, groupName: 'powerUser', privileged: false },
      { groupId: 4, groupName: 'powerUser2', privileged: false }
    ]);
    const all = (await client.get(choices)).data;
    assert.equal(all.length, 5);
    assert.equal(all[2].privileged, true);
    assert.equal((await manager.get('api/admin/groups')).status, 403);
    assert.equal(
      (await manager.patch('api/admin/groups/2', { privileges: [] })).status,
      403
    );
    assert.equal((await apiTest.clients.frank.get(users)).status, 403);
    assert.equal((await apiTest.clients.bob.get(choices)).status, 403);
  });

  test('includes ungrouped accounts and filters before counting and paging', async () => {
    const created = await manager.post(users, { ...account, groups: [] });
    assert.equal(created.status, 201);
    const list = await manager.get(users + '?limit=1');
    assert.equal(list.data.totalItems, 3);
    assert.equal(list.data.items.length, 1);
    const { items } = (await manager.get(users)).data;
    assert.deepEqual(items.map((u: { loginId: string }) => u.loginId).sort(), [
      'bob',
      'carol',
      'new'
    ]);
    assert.equal((await manager.get(users + '/new@example.com')).status, 200);
  });

  test('can create and edit accounts outside the manager’s own groups', async () => {
    assert.equal((await manager.post(users, account)).status, 201);
    const url = users + '/' + account.userEmail;
    assert.equal(
      (await manager.patch(url, { groups: [4], loginEnabled: false })).status,
      204
    );
    const result = await manager.get(url);
    assert.partialDeepStrictEqual(result.data, {
      groups: [4],
      loginEnabled: false
    });
    assert.ok(!('password' in result.data));
  });

  test('checks existing memberships even on password changes or removal of all groups', async () => {
    for (const name of ['alice', 'guest', 'eve', 'dave', 'frank']) {
      const url = users + '/' + name + '@example.com';
      assert.equal((await manager.get(url)).status, 403);
      assert.equal(
        (await manager.patch(url, { password: 'changed' })).status,
        403
      );
      assert.equal((await manager.patch(url, { groups: [] })).status, 403);
    }
    assert.equal(
      (await client.patch(users + '/guest@example.com', { groups: [1, 3] }))
        .status,
      204
    );
    assert.equal((await manager.get(users + '/alice@example.com')).status, 200);
  });

  test('rejects privileged or nonexistent groups on both create and update', async () => {
    const url = users + '/bob@example.com';
    for (const id of [1, 3, 5, 999]) {
      const groups = [2, id];
      assert.equal(
        (await manager.post(users, { ...account, groups })).status,
        403
      );
      assert.equal((await manager.patch(url, { groups })).status, 403);
    }
    assert.deepEqual((await manager.get(url)).data.groups, [2]);
  });
});
