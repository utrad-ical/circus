import assert from 'node:assert/strict';
import { describe, test, before, after, beforeEach } from 'node:test';
import { setUpMongoFixture } from '../../test/util-mongo.ts';
import type { ApiTest } from '../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../test/util-routes.ts';
import type * as mongo from 'mongodb';

let apiTest: ApiTest, ax: typeof apiTest.clients, db: mongo.Db;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  ax = apiTest.clients;
  db = apiTest.database.db;
});
after(async () => await apiTest.tearDown());

test('lists all my lists', async () => {
  const res = await ax.bob.get('api/mylists');
  assert.equal(res.status, 200);
  assert.equal(res.data instanceof Array, true);
  assert.ok(
    res.data.every((list: { indicator: string }) => list.indicator === 'star')
  );
});

test('returns only owned lists containing the specified resource', async () => {
  // Dave has a list containing the same series.
  const res = await ax.bob.get(
    'api/mylists/containing/series/111.222.333.444.888'
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, ['01ex36wt9c94s93j0rmk98nsj0']);
  const other = await ax.bob.get(
    'api/mylists/containing/series/111.222.333.444.666'
  );
  assert.deepEqual(other.data, []);
});

test('shared membership excludes owned lists and public lists without edit access', async () => {
  const url =
    'api/mylists/containing/clinicalCases/gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr?scope=shared';
  assert.deepEqual((await ax.bob.get(url)).data, [
    '01ezab6xqfac7hvm5s09yw1g1j'
  ]);
  assert.deepEqual((await ax.dave.get(url)).data, []);
  assert.deepEqual((await ax.carol.get(url)).data, []);
});

describe('get one my list', () => {
  test("returns the user's own list", async () => {
    const res = await ax.bob.get('api/mylists/01ewetw0chv8v5vxdtjdf6x9rk');
    assert.equal(res.status, 200);
    assert.ok('name' in res.data);
    assert.ok('resourceIds' in res.data);
  });

  test("returns another user's list when the requester is an editor", async () => {
    const res = await ax.bob.get('api/mylists/01ezab6xqfac7hvm5s09yw1g1j');
    assert.equal(res.status, 200);
    assert.equal(res.data.name, "Dave's case list");
  });

  test('returns 404 for a nonexistent my list', async () => {
    const res = await ax.bob.get('api/mylists/dummy');
    assert.equal(res.status, 404);
    assert.equal(res.data.error, 'This my list does not exist');
  });

  test("returns another user's private list when the requester is an editor", async () => {
    const myListId = '01ezab6xqfac7hvm5s09yw1g1j';
    await db
      .collection('myLists')
      .updateOne({ myListId }, { $set: { public: false } });
    const res = await ax.bob.get(`api/mylists/${myListId}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.resourceIds, [
      'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr'
    ]);
    await db
      .collection('myLists')
      .updateOne({ myListId }, { $set: { public: true } });
  });

  test('returns 403 if not granted as editor', async () => {
    const res = await ax.bob.get('api/mylists/01ez9knaakz9tgd2hpyceagj11');
    assert.equal(res.status, 403);
  });
});

describe('create new list', () => {
  test('creates a list', async () => {
    const res = await ax.bob.request({
      url: 'api/mylists',
      method: 'post',
      data: { name: 'test', resourceType: 'clinicalCases', public: false }
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.myListId.length, 26);
  });

  test('returns 400 when the list name is invalid', async () => {
    const res = await ax.bob.request({
      url: 'api/mylists',
      method: 'post',
      data: { name: '' }
    });
    assert.equal(res.status, 400);
  });
});

test('Publish My List is required only when making a list public', async t => {
  const body = { name: 'Publish', resourceType: 'series', public: true };
  const url = 'api/mylists';
  assert.equal((await ax.frank.post(url, body)).status, 403);
  const { data } = await ax.frank.post(url, { ...body, public: false });
  const item = url + '/' + data.myListId;
  t.after(async () => {
    await ax.frank.delete(item);
  });
  assert.equal((await ax.frank.patch(item, { public: true })).status, 403);
  await db
    .collection('myLists')
    .updateOne({ myListId: data.myListId }, { $set: { public: true } });
  const editors = [{ type: 'user', userEmail: 'bob@example.com' }];
  assert.equal(
    (await ax.frank.patch(item, { public: true, editors })).status,
    204
  );
  assert.equal((await ax.frank.patch(item, { public: false })).status, 204);
});

test('creates and changes indicators and lists higher priorities first', async t => {
  const {
    data: { myListId }
  } = await ax.bob.post('api/mylists', {
    name: 'Review',
    resourceType: 'series',
    public: false,
    indicator: 'question'
  });
  t.after(async () => {
    await db.collection('myLists').deleteOne({ myListId });
  });
  const url = `api/mylists/${myListId}`;
  assert.equal((await ax.bob.get(url)).data.indicator, 'question');
  assert.equal((await ax.bob.patch(url, { indicator: 'other' })).status, 400);
  assert.equal((await ax.bob.patch(url, { indicator: 'cross' })).status, 204);
  const { data } = await ax.bob.get('api/login-info/full');
  assert.equal(data.myLists[0].myListId, myListId);
  assert.equal(data.myLists[0].indicator, 'cross');
});

describe('patch list', () => {
  const userEmail = 'bob@example.com';
  const returnChangedList = async (myListId: string) =>
    await apiTest.database.db.collection('myLists').findOne({ myListId });

  test('renames the list', async () => {
    const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { name: 'new name' }
    });
    assert.equal(res.status, 204);

    const changedList = await returnChangedList(myListId);
    assert.equal(changedList?.name, 'new name');
  });

  test('makes a private list public', async () => {
    const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { public: true }
    });
    assert.equal(res.status, 204);

    const changedList = await returnChangedList(myListId);
    assert.equal(changedList?.public, true);
  });

  test('returns 403 for my list the user does not own', async () => {
    const myListId = '01ex36f2n99kjaqvpfrerrsryp';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { name: 'new name' }
    });
    assert.equal(res.status, 403);
  });

  test('returns 400 when the new list name is empty', async () => {
    const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { name: '' }
    });
    assert.equal(res.status, 400);
  });

  test('returns 400 when the new list name is too long', async () => {
    const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';
    const name = 'a'.repeat(65);
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { name }
    });
    assert.equal(res.status, 400);
  });

  test('returns 404 for a nonexistent my list', async () => {
    const myListId = 'dummyid';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'patch',
      data: { name: 'new name' }
    });
    assert.equal(res.status, 404);
  });

  describe('patch list editors', () => {
    const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';

    test('adds editors', async () => {
      const res = await ax.bob.request({
        url: `api/mylists/${myListId}`,
        method: 'patch',
        data: {
          editors: [
            { type: 'user', userEmail: 'alice@example.com' },
            { type: 'group', groupId: 2 }
          ]
        }
      });
      assert.equal(res.status, 204);

      const newList = await apiTest.database.db
        .collection('myLists')
        .findOne({ myListId });
      assert.equal(newList!.editors.length, 2);
    });

    test('returns 400 when an editor email address is invalid', async () => {
      const res = await ax.bob.request({
        url: `api/mylists/${myListId}`,
        method: 'patch',
        data: { editors: [{ type: 'user', userEmail: 'invalid@example.com' }] }
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'Invalid email address is included');
    });

    test('only admins can add groups they do not belong to', async () => {
      const editors = [{ type: 'group', groupId: 1 }];
      assert.equal(
        (await ax.bob.patch(`api/mylists/${myListId}`, { editors })).status,
        403
      );
      const other = 'api/mylists/01ezab6xqfac7hvm5s09yw1g1j';
      assert.equal(
        (
          await ax.dave.patch(other, {
            editors: [{ type: 'group', groupId: 2 }]
          })
        ).status,
        204
      );
    });

    test('returns 400 when an editor group ID is invalid', async () => {
      const res = await ax.dave.request({
        url: 'api/mylists/01ezab6xqfac7hvm5s09yw1g1j',
        method: 'patch',
        data: { editors: [{ type: 'group', groupId: 999 }] }
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'Invalid group ID is included');
    });
  });
});

describe('delete list', () => {
  test('deletes the list', async () => {
    const myListId = '01ewetywx9q6s2n5s03y3219ka';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'delete'
    });
    assert.equal(res.status, 204);

    const myList = await apiTest.database.db
      .collection('myLists')
      .findOne({ myListId });
    assert.deepEqual(myList, null);
  });

  test('returns 403 for my list the user does not own', async () => {
    const myListId = '01ex36f2n99kjaqvpfrerrsryp';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'delete'
    });
    assert.equal(res.status, 403);
  });

  test('returns 404 for a nonexistent my list', async () => {
    const myListId = 'dummyid';
    const res = await ax.bob.request({
      url: `api/mylists/${myListId}`,
      method: 'delete'
    });
    assert.equal(res.status, 404);
  });
});

describe('patch list item', () => {
  const myListId = '01ewetw0chv8v5vxdtjdf6x9rk';
  const url = `api/mylists/${myListId}/items`;

  beforeEach(async () => {
    await setUpMongoFixture(db, ['myLists']);
  });

  test('refuses a batch containing an inaccessible series even for the owner', async () => {
    const list = 'api/mylists/01ex36wt9c94s93j0rmk98nsj0';
    const res = await ax.bob.patch(list + '/items', {
      operation: 'add',
      resourceIds: ['111.222.333.444.777', '111.222.333.444.666']
    });
    assert.equal(res.status, 403);
    assert.deepEqual((await ax.bob.get(list)).data.resourceIds, [
      '111.222.333.444.888'
    ]);
  });

  test('only owners can remove inaccessible cases and nobody can add them without read access', async () => {
    const list = 'api/mylists/01ezab6xqfac7hvm5s09yw1g1j';
    const resourceIds = [
      'faeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715b'
    ];
    const items = list + '/items';
    await ax.dave.patch(list, {
      editors: [
        { type: 'group', groupId: 2 },
        { type: 'user', userEmail: 'alice@example.com' }
      ]
    });
    for (const client of [ax.alice, ax.bob]) {
      const res = await client.patch(items, { operation: 'add', resourceIds });
      assert.equal(res.status, 403);
    }
    assert.equal(
      (await ax.dave.patch(items, { operation: 'add', resourceIds })).status,
      200
    );
    assert.deepEqual(
      (
        await ax.bob.get(
          'api/mylists/containing/clinicalCases/' +
            resourceIds[0] +
            '?scope=shared'
        )
      ).data,
      ['01ezab6xqfac7hvm5s09yw1g1j']
    );
    assert.equal(
      (await ax.bob.patch(items, { operation: 'remove', resourceIds })).status,
      403
    );
    await db
      .collection('myLists')
      .updateOne(
        { myListId: '01ezab6xqfac7hvm5s09yw1g1j' },
        { $set: { ownerEmail: 'bob@example.com' } }
      );
    assert.equal(
      (await ax.bob.patch(items, { operation: 'remove', resourceIds })).data
        .changedCount,
      1
    );
  });

  test('requires readPlugin and access to all input domains for shared jobs', async t => {
    const list = 'api/mylists/01ezahm939cbyfk73g3jhw1d0b';
    await ax.dave.patch(list, {
      editors: [{ type: 'user', userEmail: 'bob@example.com' }]
    });
    const add = (id: string) =>
      ax.bob.patch(list + '/items', { operation: 'add', resourceIds: [id] });
    assert.equal((await add('01dxgwvcw65d9av37p2bsy57vb')).status, 403);
    assert.equal((await add('01f5dt3qn9877g072t9y7h7pjp')).status, 200);
    t.after(async () => {
      await setUpMongoFixture(db, ['pluginJobs']);
    });
    const jobId = '01dxgwv3k0medrvhdag4mpw9wa';
    await db
      .collection('pluginJobs')
      .updateOne(
        { jobId },
        { $set: { 'series.0.seriesUid': '111.222.333.444.777' } }
      );
    assert.equal((await add(jobId)).status, 403);
    const res = await ax.bob.get(
      'api/plugin-jobs/list/01ezahm939cbyfk73g3jhw1d0b'
    );
    assert.equal(res.data.totalItems, 1);
    assert.deepEqual(res.data.items[0].myListIds, []);
  });

  test('adds an item to a my list', async () => {
    const res = await ax.bob.patch(url, {
      operation: 'add',
      resourceIds: [
        'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715'
      ]
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.changedCount, 1);
  });

  test('returns 404 when adding a nonexistent item', async () => {
    const res = await ax.bob.patch(url, {
      operation: 'add',
      resourceIds: ['this-id-does-not-exist']
    });
    assert.equal(res.status, 404);
  });

  test('ignores duplicate additions', async () => {
    const res = await ax.bob.patch(url, {
      operation: 'add',
      resourceIds: [
        'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr',
        'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr'
      ]
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.changedCount, 0);
  });

  test('removes an item from a my list', async () => {
    const res = await ax.bob.patch(url, {
      operation: 'remove',
      resourceIds: [
        'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr'
      ]
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.changedCount, 1);
  });

  test('leaves the list unchanged when removing an item it does not contain', async () => {
    const res = await ax.bob.patch(url, {
      operation: 'remove',
      resourceIds: [
        'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715',
        'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715'
      ]
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.changedCount, 0);
  });

  test('returns 404 for a nonexistent my list', async () => {
    const res = await ax.bob.patch(`api/mylists/dummyId/items`, {
      operation: 'add',
      resourceIds: [
        'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715'
      ]
    });
    assert.equal(res.status, 404);
  });

  describe("patch other user's list", () => {
    test("adds an item to another user's list", async () => {
      const res = await ax.bob.patch(
        'api/mylists/01ezab6xqfac7hvm5s09yw1g1j/items',
        {
          operation: 'add',
          resourceIds: [
            'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715'
          ]
        }
      );
      assert.equal(res.status, 200);
      assert.equal(res.data.changedCount, 1);
    });

    test('returns 403 if not granted as editor', async () => {
      const res = await ax.bob.patch(
        'api/mylists/01ex36f2n99kjaqvpfrerrsryp/items',
        {
          operation: 'add',
          resourceIds: [
            'bfaeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715'
          ]
        }
      );
      assert.equal(res.status, 403);
    });
  });
});

describe('transaction test', () => {
  beforeEach(async () => {
    // await setUpMongoFixture(db, ['users', 'myLists']);
  });

  test('avoid collision of many create-list requests', async () => {
    const names = new Array(30).fill(0).map((_, i) => `list${i + 1}`);
    const promises = names.map(name =>
      ax.bob.request({
        url: 'api/mylists',
        method: 'post',
        data: { name, resourceType: 'clinicalCases', public: false }
      })
    );
    const responses = await Promise.all(promises);
    assert.equal(
      responses.every(res => res.status === 201),
      true
    );
    const count = await db
      .collection('myLists')
      .countDocuments({ ownerEmail: 'bob@example.com' });
    assert.equal(count, 34); // Including the ones in the fixture
  });
});
