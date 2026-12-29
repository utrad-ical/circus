import assert from 'node:assert/strict';
import { describe, test, before, after, beforeEach } from 'node:test';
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
  await setUpMongoFixture(apiTest.database.db, ['groups']);
});

test('lists groups', async () => {
  const res = await client.get('api/admin/groups');
  assert.ok(res.data.items instanceof Array);
  assert.equal(res.data.items[0].groupName, 'admin');
});

test('returns a group', async () => {
  const res = await client.get('api/admin/groups/1');
  assert.equal(res.data.groupName, 'admin');
});

test('returns 404 for a nonexistent group', async () => {
  const res1 = await client.get('api/admin/groups/7');
  assert.equal(res1.status, 404);
  const res2 = await client.get('api/admin/groups/bad');
  assert.equal(res2.status, 404);
});

test('updates a group', async () => {
  const res1 = await client.request({
    method: 'patch',
    url: 'api/admin/groups/1',
    data: { groupName: 'root' }
  });
  assert.equal(res1.status, 204);
  const res2 = await client.get('api/admin/groups/1');
  assert.equal(res2.data.groupName, 'root');
});

const basicGroupData = {
  groupName: 'sakura',
  privileges: [],
  domains: [],
  writeDomains: [],
  downloadVolumeDomains: [],
  deleteDomains: [],
  readProjects: [],
  editProjects: [],
  viewPersonalInfoProjects: [],
  moderateProjects: [],
  readPlugin: [],
  executePlugin: [],
  manageJobs: [],
  inputPersonalFeedback: [],
  inputConsensualFeedback: [],
  manageFeedback: [],
  viewPersonalInfo: []
};

test('adds a new group', async () => {
  const res = await client.request({
    method: 'post',
    url: 'api/admin/groups',
    data: basicGroupData
  });
  assert.equal(res.status, 201);
});

test('initializes global privileges only on creation', async () => {
  const { privileges, ...newGroup } = basicGroupData;
  const created = await client.post('api/admin/groups', newGroup);
  const url = 'api/admin/groups/' + created.data.groupId;
  assert.deepEqual((await client.get(url)).data.privileges, [
    'issueAccessToken',
    'publishMyList'
  ]);
  assert.equal((await client.patch(url, { privileges })).status, 204);
  assert.equal((await client.patch(url, { groupName: 'Updated' })).status, 204);
  assert.deepEqual((await client.get(url)).data.privileges, []);
});

test('rejects unregistered domains on group creation and update', async () => {
  const domains = ['sirius.org', 'unknown'];
  const created = await client.post('api/admin/groups', {
    ...basicGroupData,
    domains
  });
  assert.equal(created.status, 400);
  const updated = await client.patch('api/admin/groups/1', { domains });
  assert.equal(updated.status, 400);
  assert.deepEqual((await client.get('api/admin/groups/1')).data.domains, [
    'sirius.org'
  ]);
});

test('returns 400 for an invalid group update', async () => {
  const res1 = await client.request({
    method: 'patch',
    url: 'api/admin/groups/1',
    data: { groupName: 72 }
  });
  assert.equal(res1.status, 400);

  const res2 = await client.request({
    method: 'patch',
    url: 'api/admin/groups/1',
    data: { groupId: 45 }
  });
  assert.equal(res2.status, 400);
  assert.deepEqual(res2.data.issues[0].path, ['groupId']);

  const res3 = await client.request({
    method: 'post',
    url: 'api/admin/groups',
    data: { ...basicGroupData, groupId: 77 }
  });
  assert.equal(res3.status, 400);
  assert.deepEqual(res3.data.issues[0].path, ['groupId']);
});

const permissionsDependencies = {
  editProjects: ['readProjects'],
  viewPersonalInfoProjects: ['readProjects'],
  moderateProjects: ['readProjects', 'editProjects'],
  executePlugin: ['readPlugin'],
  manageJobs: ['readPlugin'],
  inputPersonalFeedback: ['readPlugin'],
  inputConsensualFeedback: ['readPlugin'],
  manageFeedback: ['readPlugin'],
  viewPersonalInfo: ['readPlugin']
};

const updateGroupData = async (
  data: typeof basicGroupData,
  expectedStatus: number
) => {
  const res = await client.request({
    method: 'patch',
    url: 'api/admin/groups/1',
    data
  });
  assert.equal(res.status, expectedStatus);
};

describe('group permission updates', () => {
  describe('success cases', () => {
    for (const [permission, dependencies] of Object.entries(
      permissionsDependencies
    )) {
      test(`returns 204 when dependencies for ${permission} are met`, async () => {
        const data = {
          ...basicGroupData,
          [permission]: ['sampleId'],
          ...dependencies.reduce(
            (acc, dep) => ({ ...acc, [dep]: ['sampleId'] }),
            {}
          )
        };

        await updateGroupData(data, 204);
      });
    }
  });

  describe('failure cases', () => {
    for (const permission of Object.keys(permissionsDependencies)) {
      test(`returns 400 when dependencies for ${permission} are missing`, async () => {
        const data = {
          ...basicGroupData,
          [permission]: ['sampleId']
        };

        await updateGroupData(data, 400);
      });
    }
  });
});

test('lists global privileges with captions', async () => {
  const res = await client.get('api/admin/global-privileges');
  assert.ok(res.data.length > 1);
  assert.equal(
    res.data.every((p: any) => p.privilege && p.caption),
    true
  );
});

const pluginId =
  'd135e1fbb368e35f940ae8e6deb171e90273958dc3938de5a8237b73bb42d9c2';
const projectId = '8883fdef6f5144f50eb2a83cd34baa44';

test('checks Read on creation and on the merged state of a partial update', async () => {
  const created = await client.request({
    method: 'post',
    url: 'api/admin/groups',
    data: { ...basicGroupData, editProjects: [projectId] }
  });
  assert.equal(created.status, 400);
  const patch = (data: object) =>
    client.request({
      method: 'patch',
      url: 'api/admin/groups/2',
      data
    });
  assert.equal((await patch({ manageJobs: [pluginId] })).status, 204);
  assert.equal((await patch({ readPlugin: [] })).status, 400);
  assert.equal((await patch({ readProjects: [] })).status, 400);
  assert.equal((await patch({ editProjects: [] })).status, 400);
});

describe('batch permission updates', () => {
  const get = async (id: number) =>
    (await client.get('api/admin/groups/' + id)).data;
  const change = async (groupId: number, permissions: object) => ({
    groupId,
    updatedAt: (await get(groupId)).updatedAt,
    permissions
  });
  const save = (groups: object[], user = client) =>
    user.request({
      method: 'patch',
      url: 'api/admin/permissions',
      data: { groups }
    });

  test('checks domain dependencies within each group and rejects unknown domains', async () => {
    const names = ['sirius.org'];
    for (const permissions of [
      { writeDomains: names },
      { downloadVolumeDomains: names },
      { domains: names, deleteDomains: names },
      { domains: ['unknown'] }
    ]) {
      assert.equal((await save([await change(3, permissions)])).status, 400);
    }
    const allowed = { domains: names, downloadVolumeDomains: names };
    assert.equal((await save([await change(3, allowed)])).status, 204);
    assert.equal(
      (await client.patch('api/admin/groups/3', { domains: [] })).status,
      400
    );
    assert.deepEqual((await get(3)).writeDomains, []);
  });

  test('changes permissions across groups and leaves unrelated settings intact', async () => {
    const response = await save([
      await change(2, { executePlugin: [] }),
      await change(3, {
        readPlugin: [pluginId],
        executePlugin: [pluginId],
        readProjects: [projectId]
      })
    ]);
    assert.equal(response.status, 204);
    const group = await get(2);
    assert.deepEqual(group.executePlugin, []);
    assert.deepEqual(group.readPlugin, [pluginId]);
    assert.deepEqual(group.editProjects, [projectId]);
    assert.equal(group.groupName, 'powerUser');
    assert.deepEqual((await get(3)).executePlugin, [pluginId]);
  });

  test('rolls back all groups on invalid permissions or a stale edit', async () => {
    const first = await change(2, { executePlugin: [] });
    const other = await change(3, { readPlugin: [pluginId] });
    assert.equal(
      (await save([first, await change(3, { executePlugin: [pluginId] })]))
        .status,
      400
    );
    assert.equal(
      (await save([first, await change(3, { readProjects: ['absent'] })]))
        .status,
      400
    );
    assert.equal(
      (await save([first, { ...other, updatedAt: '2000-01-01T00:00:00.000Z' }]))
        .status,
      409
    );
    assert.deepEqual((await get(2)).executePlugin, [pluginId]);
    assert.deepEqual((await get(3)).readProjects, []);
  });

  test('can edit visible targets when an old Read grant references a missing target', async () => {
    const oldId = 'a'.repeat(64);
    await apiTest.database.db
      .collection('groups')
      .updateOne({ groupId: 3 }, { $set: { readPlugin: [oldId] } });
    const response = await save([
      await change(3, {
        readPlugin: [oldId, pluginId],
        executePlugin: [pluginId]
      })
    ]);
    assert.equal(response.status, 204);
    assert.deepEqual((await get(3)).readPlugin, [oldId, pluginId]);
  });

  test('requires manageServer and only accepts permissions once per group', async () => {
    const entry = await change(2, { executePlugin: [] });
    assert.equal((await save([entry], apiTest.clients.bob)).status, 403);
    assert.equal((await save([entry, entry])).status, 400);
    assert.equal(
      (await save([await change(3, { privileges: ['manageServer'] })])).status,
      400
    );
  });
});
