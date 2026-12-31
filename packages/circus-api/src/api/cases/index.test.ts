import type { TestQueryParams } from '../../test/util-http.ts';
import assert from 'node:assert/strict';
import { describe, test, before, after, beforeEach } from 'node:test';
import { setUpMongoFixture } from '../../test/util-mongo.ts';
import type { ApiTest } from '../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../test/util-routes.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { readArchive } from '../../test/util-archive.ts';
import { readFromStreamTillEnd } from '../../test/util-stream.ts';
import {
  compileSearchQuery,
  parseSearchQuery,
  caseSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';

let apiTest: ApiTest, ax: typeof apiTest.clients;
before(async () => {
  apiTest = await setUpAppForRoutesTest();
  ax = apiTest.clients;
});
after(async () => await apiTest.tearDown());

const cid = 'faeb503e97f918c882453fd2d789f50f4250267740a0b3fbcc85a529f2d7715b';

describe('search', () => {
  test('excludes inaccessible domains from both the results and the count', async () => {
    const res = await ax.bob.request({
      url: 'api/cases',
      method: 'get'
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 3);
    assert.equal(res.data.totalItems, 3);
    assert.ok(!res.data.items.some((item: any) => item.caseId === cid));
    assert.equal(
      res.data.items.some((item: any) => item.revisions),
      false
    );
  });

  test('includes only owned memberships even when the user edits another list', async () => {
    const caseId =
      'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr';
    const { data } = await ax.bob.get('api/cases', {
      params: { filter: JSON.stringify({ caseId }) }
    });
    assert.deepEqual(data.items[0].myListIds.sort(), [
      '01ewes10a08z21bjnysd4p1m3f',
      '01ewetw0chv8v5vxdtjdf6x9rk'
    ]);
    const shared = await ax.carol.get(
      'api/cases/list/01ewes10a08z21bjnysd4p1m3f'
    );
    assert.deepEqual(shared.data.items[0].myListIds, []);
  });

  test('denies access when the case has no cached domains', async t => {
    const cases = apiTest.database.db.collection('clinicalCases');
    const filter = { caseId: cid };
    t.after(async () => {
      await cases.updateOne(filter, { $set: { domains: ['sirius.org'] } });
    });
    await cases.updateOne(filter, { $set: { domains: [] } });
    const res = await ax.dave.get('api/cases', {
      params: { filter: JSON.stringify(filter) }
    });
    assert.equal(res.data.totalItems, 0);
    assert.equal((await ax.dave.get(`api/cases/${cid}`)).status, 403);
  });

  test('filters cases by patient name', async () => {
    const res = await ax.dave.get('api/cases', {
      params: {
        filter: JSON.stringify({ 'patientInfo.patientName': 'Anzu' })
      }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
    assert.equal(res.data.items[0].patientInfo.patientName, 'Anzu');
  });

  test('filters cases by a regular expression on patient name', async () => {
    const res = await ax.dave.get('api/cases', {
      params: {
        filter: JSON.stringify({ 'patientInfo.patientName': { $regex: '^An' } })
      }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
    assert.equal(res.data.items[0].patientInfo.patientName, 'Anzu');
  });

  test('filters cases by a filter made from a search condition', async () => {
    const toFilter = (text: string) =>
      JSON.stringify(
        compileSearchQuery(parseSearchQuery(text), caseSearchFields)
      );
    const res = await ax.dave.get('api/cases', {
      params: { filter: toFilter('tag:happy') }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
    assert.deepEqual(res.data.items[0].tags, ['happy']);
    const res2 = await ax.dave.get('api/cases', {
      params: { filter: toFilter('patientName:An*') }
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.data.items.length, 1);
    assert.equal(res2.data.items[0].patientInfo.patientName, 'Anzu');
    const related = await ax.dave.get('api/cases', {
      params: { filter: toFilter('seriesUid:111.222.333.444.666') }
    });
    assert.equal(related.status, 200);
    assert.equal(related.data.items.length, 1);
    assert.equal(related.data.items[0].caseId, cid);
  });

  test('returns 400 when a user without permission filters by patient information', async () => {
    // Frank has no global privilege `personalInfoView`.
    const res = await ax.frank.get('api/cases', {
      params: { filter: JSON.stringify({ 'patientInfo.patientName': 'Anzu' }) }
    });
    assert.equal(res.status, 400);
  });

  test('allows searches without a patient-information filter', async () => {
    const res = await ax.frank.get('api/cases', {
      params: { filter: JSON.stringify({ caseId: cid }) }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
  });

  test('omits patient information without the viewPersonalInfo privilege', async () => {
    // Bob can read these cases but cannot see patient info in the project.
    const res = await ax.bob.get('api/cases', {
      params: {
        filter: JSON.stringify({
          'patientInfo.patientName': 'Koume'
        })
      }
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 0);
  });

  test('returns 400 for malformed search filters or sort options', async () => {
    const res1 = await ax.alice.get('api/cases', {
      params: { filter: 'invalid-json' }
    });
    assert.equal(res1.status, 400);
    assert.match(res1.data.error, /Invalid JSON was passed/);

    const res2 = await ax.alice.get('api/cases', {
      params: { sort: 'invalid-json' }
    });
    assert.equal(res2.status, 400);
    assert.match(res2.data.error, /invalid json/i);

    const res3 = await ax.alice.get('api/cases', {
      params: { sort: '{"field":11}' }
    });
    assert.equal(res3.status, 400);
    assert.match(res3.data.error, /key\/value pair/);
  });
});

describe('create', () => {
  test('creates a case', async () => {
    const res = await ax.bob.request({
      url: 'api/cases/',
      method: 'post',
      data: {
        projectId: '8883fdef6f5144f50eb2a83cd34baa44',
        series: [
          {
            seriesUid: '111.222.333.444.777',
            partialVolumeDescriptor: {
              start: 1,
              end: 200,
              delta: 1
            }
          }
        ],
        tags: [' ufo ']
      }
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.caseId.length, 26);
    assert.deepEqual(
      (await ax.bob.get(`api/cases/${res.data.caseId}`)).data.tags,
      ['ufo']
    );
  });

  test('returns 400 when the series belong to different domains', async () => {
    const res = await ax.bob.request({
      url: 'api/cases/',
      method: 'post',
      data: {
        projectId: '8883fdef6f5144f50eb2a83cd34baa44',
        series: [
          {
            seriesUid: '111.222.333.444.777',
            partialVolumeDescriptor: {
              start: 1,
              end: 200,
              delta: 1
            }
          },
          {
            seriesUid: '222.222.333.444.777',
            partialVolumeDescriptor: {
              start: 1,
              end: 200,
              delta: 1
            }
          }
        ],
        tags: []
      }
    });
    assert.equal(res.status, 400);
    assert.ok(
      res.data.error.includes('All series must belong to the same domain.')
    );
  });

  test('returns 400 when the series image range is out of bounds', async () => {
    const res = await ax.bob.request({
      url: 'api/cases/',
      method: 'post',
      data: {
        projectId: '8883fdef6f5144f50eb2a83cd34baa44',
        series: [
          {
            seriesUid: '111.222.333.444.777',
            // This is out of bounds!
            partialVolumeDescriptor: { start: 1, end: 500, delta: 1 }
          }
        ],
        tags: []
      }
    });
    assert.equal(res.status, 400);
    assert.match(res.data.error, /specified range is invalid/i);
  });

  test('rejects case creation with Edit alone', async () => {
    const res = await ax.frank.post('api/cases', {
      projectId: '8883fdef6f5144f50eb2a83cd34baa44',
      series: [
        {
          seriesUid: '111.222.333.444.555',
          partialVolumeDescriptor: { start: 1, end: 10, delta: 1 }
        }
      ],
      tags: []
    });
    assert.equal(res.status, 403);
    assert.equal(
      res.data.error,
      'You need Moderate permission to create cases in this project.'
    );
  });

  test('rejects an image range with a zero step', async () => {
    const res = await ax.bob.post('api/cases', {
      projectId: '8883fdef6f5144f50eb2a83cd34baa44',
      series: [
        {
          seriesUid: '111.222.333.444.777',
          partialVolumeDescriptor: { start: 1, end: 10, delta: 0 }
        }
      ],
      tags: []
    });
    assert.equal(res.status, 400);
    assert.equal(res.data.error, 'Invalid image range.');
  });

  test('rejects creation with a series from an inaccessible domain', async () => {
    for (const partialVolumeDescriptor of [
      { start: 1, end: 10, delta: 1 },
      'auto'
    ]) {
      const res = await ax.bob.post('api/cases', {
        projectId: '8883fdef6f5144f50eb2a83cd34baa44',
        series: [{ seriesUid: '111.222.333.444.555', partialVolumeDescriptor }],
        tags: []
      });
      assert.equal(res.status, 403);
      assert.equal(res.data.error, 'You cannot access this series.');
    }
  });

  test('rejects a missing series with either an explicit or automatic range', async () => {
    for (const partialVolumeDescriptor of [
      { start: 1, end: 10, delta: 1 },
      'auto'
    ]) {
      const res = await ax.bob.post('api/cases', {
        projectId: '8883fdef6f5144f50eb2a83cd34baa44',
        series: [{ seriesUid: '1.2.999', partialVolumeDescriptor }],
        tags: []
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.error, 'Nonexistent series.');
    }
  });
});

describe('get one case', () => {
  test('requires domain access even with project privileges', async () => {
    const url = `api/cases/${cid}`;
    assert.equal((await ax.bob.get(url)).status, 403);
    assert.equal((await ax.bob.put(`${url}/tags`, [])).status, 403);
    assert.equal((await ax.bob.request({ url, method: 'delete' })).status, 403);
    const visible =
      'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr';
    const batch = await ax.bob.patch('api/cases/tags', {
      operation: 'add',
      caseIds: [visible, cid],
      tags: ['blocked']
    });
    assert.equal(batch.status, 403);
    assert.ok(
      !(await ax.bob.get(`api/cases/${visible}`)).data.tags.includes('blocked')
    );
    assert.deepEqual((await ax.dave.get(url)).data.tags, ['happy']);
  });

  test('returns details for a single case', async () => {
    const res = await ax.dave.request({
      url: `api/cases/${cid}`,
      method: 'get'
    });
    assert.equal(res.data.projectId, '8883fdef6f5144f50eb2a83cd34baa44');
    assert.ok('revisions' in res.data);
  });

  test('returns 404 for a nonexistent case', async () => {
    const res = await ax.dave.request({
      url: 'api/cases/thiscaseisinvalid'
    });
    assert.equal(res.status, 404);
  });

  test('rejects revision reads from an unauthorized user', async () => {
    const res = await ax.guest.get(`api/cases/${cid}`);
    assert.equal(res.status, 403);
    assert.match(res.data.error, /read/);
  });
});

describe('add revision', () => {
  test('validates project statuses and searches only the latest revision', async t => {
    const { db } = apiTest.database;
    const projectId = '8883fdef6f5144f50eb2a83cd34baa44';
    const cases = db.collection('clinicalCases');
    const projects = db.collection('projects');
    const original = await cases.findOne({ caseId: cid });
    t.after(async () => {
      await cases.replaceOne({ caseId: cid }, original!);
      await projects.updateOne(
        { projectId },
        { $set: { 'revisionStatus.enabled': true } }
      );
    });
    const save = (status?: string | null) =>
      ax.dave.post(`api/cases/${cid}/revision`, {
        series: original!.latestRevision.series,
        attributes: {},
        status
      });
    const search = async () => {
      const filter = compileSearchQuery(
        parseSearchQuery('status:approved'),
        caseSearchFields
      );
      return (
        await ax.dave.get('api/cases', {
          params: { filter: JSON.stringify(filter) }
        })
      ).data.items;
    };
    assert.equal((await save('verified')).status, 400);
    assert.equal((await save(null)).status, 400);
    assert.equal((await save('approved')).status, 201);
    assert.equal((await search())[0].caseId, cid);
    assert.equal((await save()).status, 201);
    assert.deepEqual(await search(), []);
    const saved = await cases.findOne({ caseId: cid });
    assert.equal(saved!.latestRevision.status, 'draft');
    assert.equal(saved!.latestRevision.description, '');
    assert.deepEqual(saved!.tags, original!.tags);
    await projects.updateOne(
      { projectId },
      { $set: { 'revisionStatus.enabled': false } }
    );
    assert.equal((await save('approved')).status, 400);
    assert.equal((await save(null)).status, 201);
    assert.equal((await save()).status, 201);
    assert.equal(
      (await cases.findOne({ caseId: cid }))!.latestRevision.status,
      null
    );
  });

  test('applies label restrictions to new revisions only', async t => {
    const { db } = apiTest.database;
    const projectId = '8883fdef6f5144f50eb2a83cd34baa44';
    const projects = db.collection('projects');
    const cases = db.collection('clinicalCases');
    const original = await cases.findOne({ caseId: cid });
    t.after(async () => {
      await cases.replaceOne({ caseId: cid }, original!);
      await projects.updateOne(
        { projectId },
        { $set: { allowedLabelTypes: null } }
      );
    });
    const label = {
      type: 'point',
      data: { location: [1, 2, 3], color: '#00ff00', alpha: 1 }
    };
    const save = (labels: unknown[]) =>
      ax.dave.post(`api/cases/${cid}/revision`, {
        series: [{ ...original!.latestRevision.series[0], labels }],
        attributes: {}
      });
    assert.equal((await save([label])).status, 201);
    await projects.updateOne(
      { projectId },
      { $set: { allowedLabelTypes: ['voxel'] } }
    );
    assert.equal((await save([label])).status, 400);
    assert.equal(
      (
        await save([
          { type: 'voxel', data: { voxels: null, color: '#00ff00', alpha: 1 } }
        ])
      ).status,
      201
    );
    const { data } = await ax.dave.get(`api/cases/${cid}`);
    assert.equal(data.revisions.at(-2).series[0].labels[0].type, 'point');
  });

  test('rejects a newly referenced series in an inaccessible domain', async () => {
    const caseId =
      'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr';
    const res = await ax.bob.post(`api/cases/${caseId}/revision`, {
      description: 'Change series',
      attributes: {},
      status: 'draft',
      series: [
        {
          seriesUid: '111.222.333.444.666',
          partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
          labels: []
        }
      ]
    });
    assert.equal(res.status, 403);
  });

  test('only Moderate can change series, and only within the original domain', async () => {
    const url = `api/cases/${cid}/revision`;
    const entry = (seriesUid: string, end = 100) => ({
      seriesUid,
      partialVolumeDescriptor: { start: 1, end, delta: 1 },
      labels: []
    });
    const original = entry('111.222.333.444.666');
    const other = entry('111.222.333.444.555', 1);
    const external = entry('111.222.333.444.777', 1);
    const revision = (...series: (typeof original)[]) => ({
      description: 'Update case',
      attributes: {},
      status: 'review',
      series
    });
    assert.equal((await ax.frank.post(url, revision(original))).status, 201);
    assert.equal(
      (await ax.frank.post(url, revision(entry(original.seriesUid, 1)))).status,
      403
    );
    assert.equal(
      (await ax.frank.post(url, revision(original, other))).status,
      403
    );
    assert.equal(
      (await ax.dave.post(url, revision(original, external))).status,
      400
    );
    assert.equal((await ax.dave.post(url, revision(external))).status, 400);
    assert.equal(
      (await ax.dave.post(url, revision(original, other))).status,
      201
    );
    assert.equal(
      (await ax.frank.post(url, revision(other, original))).status,
      403
    );
    assert.equal((await ax.frank.post(url, revision(original))).status, 403);
    const { data } = await ax.dave.get(`api/cases/${cid}`);
    assert.deepEqual(data.domains, ['sirius.org']);
    assert.equal(data.revisions.length, 3);
    assert.equal(data.revisions[2].creator, 'dave@example.com');
  });

  test('legacy mixed-domain cases allow edits but keep their latest series configuration', async t => {
    const cases = apiTest.database.db.collection('clinicalCases');
    const mixed = 'legacy-mixed';
    const source = await cases.findOne(
      { caseId: cid },
      { projection: { _id: 0 } }
    );
    const series = [
      {
        seriesUid: '111.222.333.444.777',
        partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
        labels: []
      }
    ];
    const latestRevision = { ...source!.latestRevision, series };
    await cases.insertOne({
      ...source,
      caseId: mixed,
      domains: ['sirius.org', 'vega.org'],
      revisions: [source!.revisions[0], latestRevision],
      latestRevision
    });
    t.after(async () => {
      await cases.deleteOne({ caseId: mixed });
    });
    const url = `api/cases/${mixed}`;
    // Bob can read the latest series, but not the original one.
    assert.equal((await ax.bob.get(url)).status, 403);
    const search = await ax.bob.get('api/cases', {
      params: { filter: JSON.stringify({ caseId: mixed }) }
    });
    assert.equal(search.data.totalItems, 0);
    const revision = {
      description: 'Edit',
      attributes: {},
      status: 'draft',
      series
    };
    assert.equal(
      (await ax.frank.post(url + '/revision', revision)).status,
      201
    );
    assert.equal(
      (
        await ax.dave.post(url + '/revision', {
          ...revision,
          series: source!.revisions[0].series
        })
      ).status,
      400
    );
  });

  test('adds a revision with labels', async () => {
    const res = await ax.dave.request({
      url: `api/cases/${cid}/revision`,
      method: 'post',
      data: {
        description: 'Add labels',
        attributes: {},
        status: 'review',
        series: [
          {
            seriesUid: '111.222.333.444.666',
            partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
            labels: [
              {
                type: 'voxel',
                data: {
                  voxels: '5a616841a4fdd6066ee5c7e2d3118e0963ec1fc6',
                  color: '#00ff00',
                  alpha: 1,
                  origin: [224, 183, 50],
                  size: [64, 47, 17]
                },
                attributes: {
                  fusiform: false,
                  location: 'A-com',
                  laterality: 'Right'
                }
              },
              {
                type: 'cuboid',
                data: {
                  color: '#00ff00',
                  alpha: 0,
                  min: [1, 3, 5],
                  max: [7, 11, 13]
                },
                name: 'cuboid 1'
              },
              {
                type: 'rectangle',
                data: {
                  color: '#00ff00',
                  alpha: 0,
                  min: [1, 3],
                  max: [7, 11],
                  z: 5
                },
                name: ''
              },
              {
                type: 'polyline',
                data: {
                  color: '#ff00ff',
                  alpha: 0,
                  points: [
                    [60, 10],
                    [10, 100],
                    [140, 30],
                    [20, 30],
                    [120, 120]
                  ],
                  z: 30
                },
                name: ''
              },
              {
                type: 'point',
                data: {
                  color: '#00ff00',
                  alpha: 1,
                  location: [224, 183, 50]
                },
                name: ''
              },
              {
                type: 'ruler',
                data: {
                  color: '#00ff00',
                  alpha: 1,
                  section: {
                    origin: [0, 0, 30],
                    xAxis: [50, 0, 0],
                    yAxis: [0, 50, 0]
                  },
                  start: [10, 10, 30],
                  end: [30, 30, 30]
                },
                name: ''
              }
            ]
          }
        ]
      }
    });

    assert.equal(res.status, 201);
  });

  test('rejects a voxel payload labeled as a rectangle', async () => {
    const res = await ax.dave.request({
      url: `api/cases/${cid}/revision`,
      method: 'post',
      data: {
        description: 'Add labels',
        attributes: {},
        status: 'review',
        series: [
          {
            seriesUid: '111.222.333.444.666',
            partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
            labels: [
              {
                type: 'rectangle',
                data: {
                  voxels: '5a616841a4fdd6066ee5c7e2d3118e0963ec1fc6',
                  color: '#00ff00',
                  alpha: 0,
                  min: [1, 3, 5],
                  max: [7, 11, 13]
                }
              }
            ]
          }
        ]
      }
    });
    assert.equal(res.status, 400);
  });

  test('validates attributes against the project schemas', async () => {
    const projects = apiTest.database.db.collection('projects');
    const projectId = '8883fdef6f5144f50eb2a83cd34baa44';
    await projects.updateOne(
      { projectId },
      {
        $set: {
          caseAttributesSchema: {
            type: 'object',
            properties: { smoker: { type: 'boolean' } },
            required: ['smoker']
          },
          labelAttributesSchema: {
            type: 'object',
            properties: { location: { enum: ['MCA', 'ACA'] } }
          }
        }
      }
    );
    try {
      const post = (attributes: object, labelAttributes: object) =>
        ax.dave.post(`api/cases/${cid}/revision`, {
          description: 'Attributes',
          attributes,
          status: 'draft',
          series: [
            {
              seriesUid: '111.222.333.444.666',
              partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
              labels: [
                {
                  type: 'point',
                  name: 'p',
                  attributes: labelAttributes,
                  data: { color: '#ff0000', alpha: 1, location: [1, 2, 3] }
                }
              ]
            }
          ]
        });
      const res1 = await post({}, { location: 'ICA' });
      assert.equal(res1.status, 400);
      assert.deepEqual(
        res1.data.issues.map((i: any) => i.path),
        [
          ['attributes', 'smoker'],
          ['series', 0, 'labels', 0, 'attributes', 'location']
        ]
      );
      const res2 = await post({ smoker: true, other: 1 }, { location: 'MCA' });
      assert.equal(res2.status, 201);
      // A new case does not need the required attributes
      const res3 = await ax.bob.post('api/cases', {
        projectId,
        series: [
          {
            seriesUid: '111.222.333.444.777',
            partialVolumeDescriptor: { start: 1, end: 1, delta: 1 }
          }
        ]
      });
      assert.equal(res3.status, 201);
    } finally {
      await projects.updateOne(
        { projectId },
        { $set: { caseAttributesSchema: {}, labelAttributesSchema: {} } }
      );
    }
  });

  test('rejects revisions with missing series or invalid voxel data', async () => {
    const post = (series: any) =>
      ax.dave.post(`api/cases/${cid}/revision`, {
        description: 'Invalid',
        attributes: {},
        status: 'draft',
        series
      });
    const entry = (labels: any[]) => ({
      seriesUid: '111.222.333.444.777',
      partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
      labels
    });
    const voxel = (data: object) => ({
      type: 'voxel',
      data: { color: '#ff0000', alpha: 1, ...data }
    });
    // No series
    assert.equal((await post([])).status, 400);
    // A voxel hash without the location
    const res = await post([
      entry([voxel({ voxels: '5a616841a4fdd6066ee5c7e2d3118e0963ec1fc6' })])
    ]);
    assert.equal(res.status, 400);
    assert.deepEqual(res.data.issues[0].path.slice(0, 5), [
      'series',
      0,
      'labels',
      0,
      'data'
    ]);
    // An unknown property in data
    assert.equal(
      (await post([entry([voxel({ voxels: null, extra: 1 })])])).status,
      400
    );
  });

  test('rejects a revision that references nonexistent voxel data', async () => {
    const res = await ax.dave.request({
      url: `api/cases/${cid}/revision`,
      method: 'post',
      data: {
        description: 'Add labels',
        attributes: {},
        status: 'review',
        series: [
          {
            seriesUid: '111.222.333.444.777',
            partialVolumeDescriptor: { start: 1, end: 1, delta: 1 },
            labels: [
              {
                type: 'voxel',
                data: {
                  //invlid voxel id
                  voxels: '7777777777fdd6066ee5c7e2d3118e0963ec1fc6',
                  color: '#00ff00',
                  alpha: 0,
                  origin: [1, 3, 5],
                  size: [7, 11, 13]
                }
              }
            ]
          }
        ]
      }
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.includes('Some voxel data are missing'));
  });

  test('rejects new revisions from an unauthorized user', async () => {
    const res = await ax.guest.request({
      url: `api/cases/${cid}/revision`,
      method: 'post',
      data: { anything: 'can be used' }
    });
    assert.equal(res.status, 403);
    assert.match(res.data.error, /edit/);
  });
});

describe('put tags', () => {
  test('changes tags', async () => {
    const res = await ax.frank.put(`api/cases/${cid}/tags`, [' ufo ']);
    assert.equal(res.status, 204);
    const { data } = await ax.dave.get(`api/cases/${cid}`);
    assert.deepEqual(data.tags, ['ufo']);
  });

  test('rejects invalid tags', async () => {
    assert.equal(
      (await ax.frank.put(`api/cases/${cid}/tags`, ['unknown'])).status,
      400
    );
    const res = await ax.frank.put(`api/cases/${cid}/tags`, [123, 444]);
    assert.equal(res.status, 400);
    const res2 = await ax.dave.put(`api/cases/${cid}/tags`, { some: 'data' });
    assert.equal(res2.status, 400);
  });

  test('rejects tag writes from an unauthorized user', async () => {
    const res = await ax.guest.put(`api/cases/${cid}/tags`, []);
    assert.equal(res.status, 403);
    assert.match(res.data.error, /edit/);
  });
});

describe('search by mylist', () => {
  const myListId = '01ewes10a08z21bjnysd4p1m3f';
  test('search', async () => {
    const res = await ax.bob.get(`api/cases/list/${myListId}`);
    assert.equal(res.status, 200);
    assert.equal(
      res.data.items.some(
        (item: any) =>
          item.caseId ===
          'ankutrdbn53780cmm3489yxj01cmrm0cregtjcmveuhbi987gdhbtrdc780yn3er'
      ),
      true
    );
    assert.equal(
      res.data.items.some((item: any) => item.revisions),
      false
    );
  });

  test('filters the items of a shared list by series domain', async t => {
    const lists = apiTest.database.db.collection<{
      myListId: string;
      items: { resourceId: string; createdAt: Date }[];
    }>('myLists');
    const item = { resourceId: cid, createdAt: new Date() };
    await lists.updateOne({ myListId }, { $push: { items: item } });
    t.after(async () => {
      await lists.updateOne(
        { myListId },
        { $pull: { items: { resourceId: cid } } }
      );
    });
    const url = `api/cases/list/${myListId}`;
    assert.equal((await ax.dave.get(url)).data.totalItems, 3);
    assert.equal((await ax.carol.get(url)).data.totalItems, 2);
  });

  test('returns 404 for a nonexistent my list', async () => {
    const res = await ax.bob.get('api/cases/list/dummy');
    assert.equal(res.status, 404);
  });

  test('returns 403 for a private my list of another user', async () => {
    const res = await ax.bob.get('api/cases/list/01ex36f2n99kjaqvpfrerrsryp');
    assert.equal(res.status, 403);
  });

  test('opens a private my list of another user as an editor', async () => {
    const myListId = '01ezab6xqfac7hvm5s09yw1g1j';
    const lists = apiTest.database.db.collection('myLists');
    await lists.updateOne({ myListId }, { $set: { public: false } });
    const res = await ax.bob.get(`api/cases/list/${myListId}`);
    await lists.updateOne({ myListId }, { $set: { public: true } });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
  });

  test('returns 400 when the my list contains a different resource type', async () => {
    const res = await ax.bob.get('api/cases/list/01ex36wt9c94s93j0rmk98nsj0');
    assert.equal(res.status, 400);
  });
});

describe('patch tags', () => {
  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['clinicalCases']);
  });

  test('adds tags', async () => {
    const res = await ax.dave.patch('api/cases/tags', {
      operation: 'add',
      caseIds: [cid],
      tags: [' ufo ', 'happy']
    });
    assert.equal(res.status, 204);
    const res2 = await ax.dave.get(`api/cases/${cid}`);
    assert.deepEqual(res2.data.tags, ['happy', 'ufo']);
  });

  test('removes tags', async () => {
    const res = await ax.dave.patch('api/cases/tags', {
      operation: 'remove',
      caseIds: [cid],
      tags: ['happy']
    });
    assert.equal(res.status, 204);
    const res2 = await ax.dave.get(`api/cases/${cid}`);
    assert.deepEqual(res2.data.tags, []);
  });

  test('keeps retired tags when replacing tags, but cannot add them back', async () => {
    const cases = apiTest.database.db.collection('clinicalCases');
    await cases.updateOne({ caseId: cid }, { $set: { tags: ['retired'] } });
    const patch = (operation: string, tags: string[]) =>
      ax.dave.patch('api/cases/tags', { operation, tags, caseIds: [cid] });
    assert.equal((await patch('set', ['retired', 'happy'])).status, 204);
    assert.equal((await patch('remove', [' retired '])).status, 204);
    assert.equal((await patch('add', ['retired'])).status, 400);
    assert.equal((await patch('set', ['retired'])).status, 400);
    assert.deepEqual((await ax.dave.get(`api/cases/${cid}`)).data.tags, [
      'happy'
    ]);
  });

  test('returns 400 when the tag operation is missing', async () => {
    const res = await ax.dave.patch('api/cases/tags', {
      caseIds: [cid],
      tags: ['check']
    });
    assert.equal(res.status, 400);
  });

  test('returns 404 for a nonexistent case', async () => {
    const res = await ax.dave.patch('api/cases/tags', {
      operation: 'remove',
      caseIds: ['thisCaseDoesNotExist'],
      tags: ['check']
    });
    assert.equal(res.status, 404);
  });

  test('rejects tag additions from an unauthorized user', async () => {
    const res = await ax.guest.patch('api/cases/tags', {
      operation: 'add',
      caseIds: [cid],
      tags: ['check']
    });
    assert.equal(res.status, 403);
  });
});

describe('delete', () => {
  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['clinicalCases']);
    await setUpMongoFixture(apiTest.database.db, ['myLists']);
  });
  const caseId =
    'gfdrjivu4w8p57nv95p7n485n3p891ygy6543wedfuyt67oiulkjhtrw312wergr';

  test('forcibly deletes a case', async () => {
    const res = await ax.bob.request({
      url: `api/cases/${caseId}?force=1`,
      method: 'delete'
    });
    assert.equal(res.status, 204);
    const myList = await apiTest.database.db
      .collection('myLists')
      .findOne({ myListId: '01ewes10a08z21bjnysd4p1m3f' });
    assert.ok(!myList!.items.some((item: any) => item.resourceId === caseId));
    const aCase = await apiTest.database.db
      .collection('clinicalCases')
      .findOne({ caseId });
    assert.deepEqual(aCase, null);
  });

  test('returns 403 for an unauthorized user', async () => {
    const res = await ax.alice.request({
      url: `api/cases/${caseId}`,
      method: 'delete'
    });
    assert.equal(res.status, 403);
    assert.equal(
      res.data.error,
      'You do not have "moderate" privilege of this project.'
    );
  });

  test('returns 409 when a my list contains the case', async () => {
    const res = await ax.bob.request({
      url: `api/cases/${caseId}`,
      method: 'delete'
    });
    assert.equal(res.status, 409);
    assert.equal(res.data.code, 'IN_MY_LIST');
    assert.equal(res.data.error, "This case is in someone's my list.");
  });

  test('returns 404 for a nonexistent case', async () => {
    const res = await ax.bob.request({
      url: 'api/cases/nonexistentCaseId',
      method: 'delete'
    });
    assert.equal(res.status, 404);
  });

  test('transaction tests', async () => {
    const promise = () => {
      return ax.bob.request({
        url: `api/cases/${caseId}?force=1`,
        method: 'delete'
      });
    };
    const arr = [];
    for (let i = 0; i < 10; i++) {
      arr.push(promise());
    }
    try {
      await Promise.all(arr);
    } catch (err) {
      console.log(err);
    }
  });
});

describe('export-mhd', () => {
  const seriesUid = '333.444.555.666.777'; // images: 1-10
  const exportCase = (caseId: string, projectId: string) => {
    const revision = {
      creator: 'bob@example.com',
      date: new Date(),
      description: 'Created',
      attributes: {},
      status: 'draft',
      series: [
        {
          seriesUid,
          partialVolumeDescriptor: { start: 3, end: 7, delta: 1 },
          labels: []
        }
      ]
    };
    return {
      caseId,
      projectId,
      latestRevision: revision,
      revisions: [revision],
      tags: [],
      domains: ['sirius.org'],
      createdAt: new Date(),
      updatedAt: new Date()
    };
  };

  before(async () => {
    await apiTest.database.db
      .collection('clinicalCases')
      .insertMany([
        exportCase('export-a', '8883fdef6f5144f50eb2a83cd34baa44'),
        exportCase('export-b', 'another-project')
      ]);
    const series = await apiTest.dicomFileRepository.getSeries(seriesUid);
    for (let i = 1; i <= 10; i++) {
      const file = path.join(
        import.meta.dirname,
        `../../../test/dicom/head-first${String(i).padStart(3, '0')}.dcm`
      );
      await series.save(i, new Uint8Array(fs.readFileSync(file)).buffer);
    }
  });

  after(async () => {
    await apiTest.database.db
      .collection('clinicalCases')
      .deleteMany({ caseId: { $in: ['export-a', 'export-b'] } });
    await apiTest.dicomFileRepository.deleteSeries(seriesUid);
  });

  const download = (params: TestQueryParams, user: keyof typeof ax = 'dave') =>
    ax[user].get('api/cases/export-mhd', {
      params,
      responseType: 'arraybuffer'
    });

  const dimSize = (mhd?: Uint8Array) =>
    /DimSize = (.*)/.exec(new TextDecoder().decode(mhd))![1];

  test('exports the partial volume as zip', async () => {
    const res = await download({
      caseIds: 'export-a',
      compressionFormat: 'zip'
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/zip');
    assert.match(
      res.headers.get('content-disposition') ?? '',
      /attachment; filename="case-export.zip"/
    );
    const files = await readArchive('zip', new Blob([res.data]).stream());
    const json = JSON.parse(
      new TextDecoder().decode(files.get('export-a/data.json'))
    );
    assert.deepEqual(json.originalSeriesMeta, {
      [seriesUid]: { images: '1-10' }
    });
    assert.match(dimSize(files.get('export-a/vol000.mhd')), / 5$/);
  });

  test('exports the whole series as tar.gz', async () => {
    const res = await download({ caseIds: 'export-a', fullOriginalVolume: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/gzip');
    const files = await readArchive('tgz', new Blob([res.data]).stream());
    assert.match(dimSize(files.get('export-a/vol000.mhd')), / 10$/);
  });

  test('reports the progress', async () => {
    const issued = await ax.dave.post('api/progress', {});
    const { progressId } = issued.data;
    const sse = await ax.dave.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    const events = readFromStreamTillEnd(sse.data as Readable);
    const res = await download({ caseIds: 'export-a', progressId });
    assert.equal(res.status, 200);
    assert.match(
      await events,
      /event: finish\ndata: \{"message":"Packed 1 case\(s\)."\}/
    );
  });

  test('reports an error before the download in the progress', async () => {
    const issued = await ax.dave.post('api/progress', {});
    const { progressId } = issued.data;
    const res = await download({ caseIds: 'export-a,export-b', progressId });
    assert.equal(res.status, 403);
    const sse = await ax.dave.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    assert.match(
      await readFromStreamTillEnd(sse.data as Readable),
      /event: error\ndata: \{"message":"You do not have enough read privilege/
    );
  });

  test('reports an invalid query in the progress', async () => {
    const issued = await ax.dave.post('api/progress', {});
    const { progressId } = issued.data;
    const caseIds = Array.from({ length: 101 }, (_, i) => `c${i}`).join(',');
    const res = await download({ caseIds, progressId });
    assert.equal(res.status, 400);
    const sse = await ax.dave.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    assert.match(
      await readFromStreamTillEnd(sse.data as Readable),
      /event: error\ndata: \{"message":"Validation failed: caseIds: /
    );
  });

  test('rejects invalid queries', async () => {
    const caseIds = Array.from({ length: 101 }, (_, i) => `c${i}`).join(',');
    for (const params of [
      { caseIds },
      { caseIds: 'export-a,export-b', revisionIndex: 0 },
      { caseIds: 'export-a', fullOriginalVolume: 'true' },
      { caseIds: 'export-a', unknown: 1 },
      { caseIds: 'nonexistent' },
      { caseIds: 'export-a', revisionIndex: 1 }
    ]) {
      const res = await download(params);
      assert.equal(res.status, 400, JSON.stringify(params));
    }
  });

  test('requires Download Volume only for domains of the exported revision', async t => {
    const db = apiTest.database.db;
    const doc = exportCase('two-domains', '8883fdef6f5144f50eb2a83cd34baa44');
    const older = structuredClone(doc.latestRevision);
    older.series[0].seriesUid = '111.222.333.444.777';
    doc.revisions.unshift(older);
    doc.domains.push('vega.org');
    await db.collection('clinicalCases').insertOne(doc);
    await db
      .collection('groups')
      .updateOne({ groupId: 4 }, { $set: { downloadVolumeDomains: [] } });
    t.after(async () => {
      await db.collection('clinicalCases').deleteOne({ caseId: doc.caseId });
      await setUpMongoFixture(db, ['groups']);
    });
    const caseIds = doc.caseId;
    assert.equal((await download({ caseIds })).status, 200);
    assert.equal((await download({ caseIds, revisionIndex: 0 })).status, 403);
    assert.equal((await download({ caseIds }, 'frank')).status, 403);
  });

  test('rejects users without enough privileges', async () => {
    const blocked = await download({ caseIds: 'export-a' }, 'bob');
    assert.equal(blocked.status, 403); // project access but no domain access
    const res1 = await download({ caseIds: 'export-a' }, 'alice');
    assert.equal(res1.status, 403); // no project access
    const res2 = await download({ caseIds: 'export-a,export-b' });
    assert.equal(res2.status, 403); // cannot read the project
  });

  test("rejects someone else's progress ID", async () => {
    const issued = await ax.carol.post('api/progress', {});
    const res = await download({
      caseIds: 'export-a',
      progressId: issued.data.progressId
    });
    assert.equal(res.status, 400);
  });
});
