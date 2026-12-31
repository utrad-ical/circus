import type { TestQueryParams } from '../../test/util-http.ts';
import type { ModelEntries } from '../../interface.ts';
import assert from 'node:assert/strict';
import {
  describe,
  test,
  before,
  after,
  beforeEach,
  afterEach
} from 'node:test';
import type { TestHttpClient } from '../../test/util-http.ts';
import { packTar } from 'modern-tar';
import type { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'path';
import { setUpMongoFixture } from '../../test/util-mongo.ts';
import type { ApiTest } from '../../test/util-routes.ts';
import { setUpAppForRoutesTest } from '../../test/util-routes.ts';
import { readFromStreamTillEnd } from '../../test/util-stream.ts';
import { readArchive } from '../../test/util-archive.ts';
import {
  compileSearchQuery,
  parseSearchQuery,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';

let apiTest: ApiTest, ax: typeof apiTest.clients;

before(async () => {
  apiTest = await setUpAppForRoutesTest();
  ax = apiTest.clients;
});

after(async () => await apiTest.tearDown());

test('returns search results', async () => {
  const res = await ax.dave.request({
    url: 'api/series',
    method: 'get'
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.items.length, 9);
});

test('returns metadata for a single series', async () => {
  const res = await ax.dave.request({
    url: 'api/series/111.222.333.444.666',
    method: 'get'
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.manufacturer, 'Hatsushiba');
});

test('returns 403 for a series in an inaccessible domain', async () => {
  const res = await ax.guest.request({
    url: 'api/series/111.222.333.444.777',
    method: 'get'
  });
  assert.equal(res.status, 403);
});

test('returns 400 when a user without permission filters by patient information', async () => {
  const res = await ax.frank.request({
    url: 'api/series',
    method: 'get',
    params: { filter: JSON.stringify({ 'patientInfo.patientName': 'Koume' }) }
  });
  assert.equal(res.status, 400);
});

test('allows searches without a patient-information filter', async () => {
  const res = await ax.frank.request({
    url: 'api/series',
    method: 'get',
    params: { filter: JSON.stringify({ seriesUid: '222.333.444.555.666' }) }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.items.length, 1);
});

describe('filters made from search conditions', () => {
  const search = async (client: TestHttpClient, text?: string) =>
    await client.request({
      url: 'api/series',
      method: 'get',
      params: text === undefined ? {} : { filter: toFilter(text) }
    });

  const toFilter = (text: string) =>
    JSON.stringify(
      compileSearchQuery(parseSearchQuery(text), seriesSearchFields)
    );

  const uids = (res: { data: { items: { seriesUid: string }[] } }) =>
    res.data.items.map(i => i.seriesUid).sort();

  test('give the same results as the equivalent filters', async () => {
    const pairs: [string, object][] = [
      ['modality:CT', { modality: 'CT' }],
      ['modality:CT,MR', { modality: { $in: ['CT', 'MR'] } }],
      ['patientName:K*', { 'patientInfo.patientName': { $regex: '^K' } }],
      [
        'patientName:K*,Anzu',
        { 'patientInfo.patientName': { $in: [{ $regex: '^K' }, 'Anzu'] } }
      ],
      ['age:20..60', { 'patientInfo.age': { $gte: 20, $lte: 60 } }],
      [
        'seriesDate:>=2020-01-01',
        { seriesDate: { $gte: { $date: '2020-01-01T00:00:00Z' } } }
      ],
      ['domain:vega.org', { domain: 'vega.org' }],
      [
        'updatedAt:<2022-01-01',
        { updatedAt: { $lt: { $date: '2022-01-01T00:00:00Z' } } }
      ],
      [
        'modality:CT OR patientId:015',
        { $or: [{ modality: 'CT' }, { 'patientInfo.patientId': '015' }] }
      ]
    ];
    for (const [text, filter] of pairs) {
      const byText = await search(ax.dave, text);
      const byFilter = await ax.dave.request({
        url: 'api/series',
        method: 'get',
        params: { filter: JSON.stringify(filter) }
      });
      assert.equal(byText.status, 200, text);
      assert.ok(byText.data.items.length > 0, text);
      assert.deepEqual(uids(byText), uids(byFilter), text);
    }
  });

  test('exclude with $nor', async () => {
    const all = await search(ax.dave);
    const ct = await search(ax.dave, 'modality:CT');
    const notCt = await search(ax.dave, '-modality:CT');
    assert.equal(notCt.status, 200);
    assert.equal(
      notCt.data.items.length,
      all.data.items.length - ct.data.items.length
    );
    assert.ok(notCt.data.items.every((i: any) => i.modality !== 'CT'));
  });

  test('exclude by a date', async () => {
    const all = await search(ax.dave);
    const after = await search(ax.dave, 'seriesDate:>=2020-01-01');
    const notAfter = await search(ax.dave, '-seriesDate:>=2020-01-01');
    assert.equal(notAfter.status, 200, JSON.stringify(notAfter.data));
    assert.equal(
      notAfter.data.items.length,
      all.data.items.length - after.data.items.length
    );
  });

  test('search by domain only within the accessible domains', async () => {
    const vega = await search(ax.dave, 'domain:vega.org');
    assert.deepEqual(uids(vega), [
      '111.222.333.444.777',
      '111.222.333.444.888'
    ]);
    const outside = await search(ax.bob, 'domain:sirius.org');
    assert.equal(outside.status, 200);
    assert.equal(outside.data.items.length, 0);
  });

  test('search by updatedAt', async () => {
    const old = await search(ax.dave, 'updatedAt:<2022-01-01');
    assert.deepEqual(uids(old), ['111.222.333.444.444']);
  });

  test('check unknown fields in $nor', async () => {
    const res = await ax.dave.request({
      url: 'api/series',
      method: 'get',
      params: { filter: JSON.stringify({ $nor: [{ foo: 1 }] }) }
    });
    assert.equal(res.status, 400);
    const empty = await ax.dave.request({
      url: 'api/series',
      method: 'get',
      params: { filter: JSON.stringify({ $nor: [] }) }
    });
    assert.equal(empty.status, 400);
  });

  test('check the permission for patient information, also in $nor', async () => {
    for (const text of [
      'patientName:Koume',
      '-patientName:Koume',
      'modality:CT OR -(age:20)'
    ]) {
      const res = await search(ax.frank, text);
      assert.equal(res.status, 400, text);
    }
    const res = await search(ax.frank, 'modality:CR');
    assert.equal(res.status, 200);
  });
});

describe('getOrientation', () => {
  test('head-first ascending order', async () => {
    const res = await ax.dave.request({
      url: 'api/series/333.444.555.666.777/orientation',
      method: 'get',
      params: { start: 1, end: 10 }
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { orientation: 'head-first' });
  });

  test('unspecified start/end', async () => {
    const res = await ax.dave.request({
      url: 'api/series/333.444.555.666.777/orientation',
      method: 'get'
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { orientation: 'head-first' });
  });

  test('returns 400 when the image range is out of bounds', async () => {
    const res = await ax.dave.request({
      url: 'api/series/333.444.555.666.777/orientation',
      method: 'get',
      params: { start: 1, end: 100 }
    });
    assert.equal(res.status, 400);
    assert.equal(
      res.data.error,
      'The given start/end number is out of bounds.'
    );
  });

  test('returns 403 when the user lacks access', async () => {
    const res = await ax.guest.request({
      url: 'api/series/333.444.555.666.777/orientation',
      method: 'get',
      params: { start: 1, end: 10 }
    });
    assert.equal(res.status, 403);
    assert.equal(
      res.data.error,
      'You do not have privilege to access this series.'
    );
  });

  test('returns 500 when the series exists in the database but is missing from the repository', async () => {
    const res = await ax.dave.request({
      url: 'api/series/111.222.333.444.555/orientation',
      method: 'get',
      params: { filter: JSON.stringify({ start: 1, end: 10 }) }
    });
    assert.equal(res.status, 500);
    assert.equal(res.data.error, 'no image');
  });
});

describe('Upload', () => {
  const dicomDir = path.join(import.meta.dirname, '../../../test/dicom');
  const brain = path.join(dicomDir, 'CT-MONO2-16-brain.dcm');
  const brainUid =
    '2.16.840.1.113662.2.1.2519.21582.2990505.2105152.2381633.20';

  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['series']);
  });

  const file = async (p: string) =>
    new Blob([new Uint8Array(await fs.readFile(p))]);

  // A file that looks like DICOM but is broken
  const brokenDicom = () => {
    const data = new Uint8Array(200).fill(0xff);
    data.set(new TextEncoder().encode('DICM'), 128);
    return new Blob([data]);
  };

  // Minimal DICOMDIR, with only the meta header
  const dicomDirFile = () => {
    const element = (el: number, value: string) => {
      if (value.length % 2) value += '\0';
      const buf = new Uint8Array(8 + value.length);
      const view = new DataView(buf.buffer);
      view.setUint16(0, 2, true);
      view.setUint16(2, el, true);
      buf.set(new TextEncoder().encode('UI'), 4);
      view.setUint16(6, value.length, true);
      buf.set(new TextEncoder().encode(value), 8);
      return buf;
    };
    return new Blob([
      new Uint8Array(128),
      'DICM',
      element(0x0002, '1.2.840.10008.1.3.10'),
      element(0x0010, '1.2.840.10008.1.2.1')
    ]);
  };

  const upload = async (
    files: [Blob, string][],
    opts: { client?: TestHttpClient; url?: string } = {}
  ) => {
    const {
      client = apiTest.clients.dave,
      url = 'api/series/domain/sirius.org'
    } = opts;
    const fd = new FormData();
    for (const [blob, name] of files) fd.append('files', blob, name);
    return await client.post(url, fd);
  };

  const imagesOf = async (seriesUid: string) =>
    (await apiTest.database.db.collection('series').findOne({ seriesUid }))
      ?.images;

  test('imports a DICOM file', async () => {
    const res = await upload([[await file(brain), 'brain.dcm']]);
    assert.equal(res.status, 201);
    assert.deepEqual(res.data, { imported: 1, skipped: [], errors: [] });
    assert.equal(await imagesOf(brainUid), '8');
  });

  test('imports archives and files in one request', async () => {
    const tar = await packTar(
      await Promise.all(
        [1, 2, 3].map(async i => {
          const body = await fs.readFile(
            path.join(dicomDir, `head-first00${i}.dcm`)
          );
          return {
            header: { name: `d/${i}.dcm`, size: body.length, type: 'file' },
            body: new Uint8Array(body)
          } as const;
        })
      )
    );
    const tgz = await new Response(
      new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'))
    ).blob();
    const res = await upload([
      [await file(path.join(dicomDir, 'test.zip')), 'test.zip'],
      [tgz, 'head.tar.gz'],
      [new Blob(['hello']), 'dir/readme.txt'],
      [dicomDirFile(), 'cd/DICOMDIR']
    ]);
    assert.equal(res.status, 201);
    assert.deepEqual(res.data, {
      imported: 4,
      skipped: [
        { file: 'dir/readme.txt', reason: 'Not a DICOM file' },
        { file: 'cd/DICOMDIR', reason: 'DICOMDIR' }
      ],
      errors: []
    });
    assert.equal(await imagesOf(brainUid), '8');
  });

  test('continues after a broken file and returns 422', async () => {
    const res = await upload([
      [brokenDicom(), 'broken.dcm'],
      [new Blob(['PK\x03\x04broken']), 'broken.zip'],
      [await file(brain), 'brain.dcm']
    ]);
    assert.equal(res.status, 422);
    assert.equal(res.data.imported, 1);
    assert.deepEqual(
      res.data.errors.map((e: any) => e.file),
      ['broken.dcm', 'broken.zip']
    );
    assert.match(res.data.errors[1].reason, /^Invalid archive/);
    assert.equal(await imagesOf(brainUid), '8');
  });

  test('returns 400 when there is no DICOM file', async () => {
    const res = await upload([[new Blob(['hello']), 'a.txt']]);
    assert.equal(res.status, 400);
    assert.deepEqual(res.data.skipped, [
      { file: 'a.txt', reason: 'Not a DICOM file' }
    ]);
  });

  test('accepts the legacy single-file URL', async () => {
    const res = await upload([[await file(brain), 'brain.dcm']], {
      url: 'api/series/domain/sirius.org/single'
    });
    assert.equal(res.status, 201);
    assert.equal(res.data, '');
    assert.equal(await imagesOf(brainUid), '8');
  });

  test('returns error details from the legacy single-file URL', async () => {
    const res = await upload([[brokenDicom(), 'broken.dcm']], {
      url: 'api/series/domain/sirius.org/single'
    });
    assert.equal(res.status, 422);
    assert.equal(res.data.errors[0].file, 'broken.dcm');
  });

  test('rejects upload into an inaccessible domain', async () => {
    const res = await upload([[await file(brain), 'brain.dcm']], {
      client: apiTest.clients.bob
    });
    assert.equal(res.status, 403);
    assert.match(res.data.error, /You cannot upload to this domain/);
  });

  test('read access alone does not allow uploads through either route', async () => {
    for (const suffix of ['', '/single']) {
      const res = await upload([[await file(brain), 'brain.dcm']], {
        client: ax.frank,
        url: 'api/series/domain/sirius.org' + suffix
      });
      assert.equal(res.status, 403);
    }
    assert.equal(await imagesOf(brainUid), undefined);
  });

  test('cannot replace or append images through a different domain', async () => {
    const seriesUid = '1.2.276.0.7230010.3.1.3.3289186935.22648.1590026998.548';
    const first = await file(path.join(dicomDir, 'foot-first001.dcm'));
    const second = await file(path.join(dicomDir, 'foot-first002.dcm'));
    const series = apiTest.database.db.collection('series');
    assert.equal((await upload([[first, '1.dcm']])).status, 201);
    const original = await series.findOne({ seriesUid });

    // Dave can upload to both domains. Change a pixel in the replacement.
    const replacement = new Uint8Array(await first.arrayBuffer());
    replacement[replacement.length - 1] ^= 1;
    const res = await upload(
      [
        [new Blob([replacement]), '1.dcm'],
        [second, '2.dcm']
      ],
      { url: 'api/series/domain/vega.org' }
    );
    assert.equal(res.status, 422);
    assert.equal(res.data.imported, 0);
    assert.equal(res.data.errors.length, 2);
    for (const error of res.data.errors)
      assert.match(error.reason, /different domain/);

    assert.deepEqual(await series.findOne({ seriesUid }), original);
    const stored = await apiTest.dicomFileRepository.getSeries(seriesUid);
    assert.equal(stored.images, '1');
    assert.deepEqual(await stored.load(1), await first.arrayBuffer());
  });

  test('reports the progress with the log', async () => {
    const { dave } = apiTest.clients;
    const progressId = (await dave.post('api/progress', {})).data.progressId;
    const sse = await dave.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    const events = readFromStreamTillEnd(sse.data as Readable);
    const res = await upload(
      [
        [await file(brain), 'brain.dcm'],
        [brokenDicom(), 'broken.dcm']
      ],
      { url: `api/series/domain/sirius.org?progressId=${progressId}` }
    );
    assert.equal(res.status, 422);
    const text = await events;
    assert.match(text, /event: log\ndata: .*"Imported brain.dcm"/);
    assert.match(text, /"level":"error","message":"Failed broken.dcm: /);
    assert.match(
      text,
      /event: finish\ndata: {"message":"Imported 1 file\(s\), failed 1."}/
    );
  });
});

describe('Change domain', () => {
  const uid = '111.222.333.444.888';
  const url = (id: string) => `api/series/${id}/domain`;

  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, [
      'series',
      'clinicalCases',
      'pluginJobs'
    ]);
  });

  test('only Manage Server is required and case domains follow the series', async () => {
    const db = apiTest.database.db;
    const series = db.collection('series');
    const target = { domain: 'default' };
    assert.equal((await ax.bob.patch(url(uid), target)).status, 403);
    assert.equal(
      (await ax.alice.patch(url(uid), { domain: 'unknown' })).status,
      400
    );
    assert.equal((await ax.alice.patch(url('1.2.999'), target)).status, 404);
    const before = await series.findOne({ seriesUid: uid });
    assert.equal((await ax.alice.patch(url(uid), target)).status, 204);
    assert.deepEqual(await series.findOne({ seriesUid: uid }), {
      ...before,
      ...target
    });
    const cases = await db
      .collection('clinicalCases')
      .find({ 'revisions.series.seriesUid': uid })
      .toArray();
    assert.ok(
      cases.length &&
        cases.every(
          c => c.domains.length === 1 && c.domains[0] === target.domain
        )
    );
  });

  test('checks earlier revisions and allows repairing a mixed case', async () => {
    const db = apiTest.database.db;
    const cases = db.collection<{
      revisions: { series: { seriesUid: string }[] }[];
      domains: string[];
    }>('clinicalCases');
    const historical = '222.333.444.555.666';
    const filter = { 'revisions.series.seriesUid': uid };
    await cases.updateOne(filter, {
      $push: {
        revisions: {
          $each: [{ series: [{ seriesUid: historical }] }],
          $position: 0
        }
      },
      $set: { domains: ['vega.org', 'sirius.org'] }
    });
    assert.equal(
      (await ax.dave.patch(url(historical), { domain: 'default' })).status,
      409
    );
    assert.equal(
      (await ax.dave.patch(url(historical), { domain: 'vega.org' })).status,
      204
    );
    assert.deepEqual(
      (await cases.findOne({ 'revisions.series.seriesUid': historical }))!
        .domains,
      ['vega.org']
    );
    assert.equal(
      (await ax.dave.patch(url(historical), { domain: 'default' })).status,
      409
    );
  });

  test('rejects queued and running jobs and moves that would split a finished job', async () => {
    const domain = 'default';
    const queued = '111.222.333.444.777';
    assert.equal((await ax.dave.patch(url(queued), { domain })).status, 409);
    await apiTest.database.db
      .collection('pluginJobs')
      .updateOne({ status: 'in_queue' }, { $set: { status: 'processing' } });
    assert.equal((await ax.dave.patch(url(queued), { domain })).status, 409);
    assert.equal(
      (await ax.dave.patch(url('111.222.333.444.555'), { domain })).status,
      409
    );
  });
});

describe('Delete', () => {
  test('deletes a single series', async () => {
    const res = await ax.dave.request({
      url: 'api/series/222.333.444.555.666',
      method: 'delete'
    });
    assert.equal(res.status, 204);
    const series = await apiTest.database.db
      .collection('series')
      .findOne({ seriesUid: '222.333.444.555.666' });
    assert.deepEqual(series, null);
  });

  test('requires Delete in the series domain even for a server administrator', async () => {
    const url = 'api/series/222.222.333.444.777';
    assert.equal((await ax.dave.delete(url + '?force=1')).status, 403);
    assert.equal((await ax.frank.delete(url)).status, 403);
  });

  test('returns 403 for a series outside the domains', async () => {
    const res = await ax.alice.request({
      url: 'api/series/222.222.333.444.777',
      method: 'delete'
    });
    assert.equal(res.status, 403);
    const series = await apiTest.database.db
      .collection('series')
      .findOne({ seriesUid: '222.222.333.444.777' });
    assert.ok(series);
  });

  test('returns 404 for a nonexistent series', async () => {
    const res = await ax.dave.request({
      url: 'api/series/222.222.222.222.222',
      method: 'delete'
    });
    assert.equal(res.status, 404);
  });

  test('returns 409 when a plug-in job references the series', async () => {
    const res = await ax.dave.request({
      url: 'api/series/111.222.333.444.555?force=1',
      method: 'delete'
    });
    assert.equal(res.status, 409);
    assert.equal(res.data.code, 'SERIES_IN_JOB');
  });

  test('returns 409 when a clinical case references the series', async () => {
    const res = await ax.carol.request({
      url: 'api/series/111.222.333.444.888?force=1',
      method: 'delete'
    });
    assert.equal(res.status, 409);
    assert.equal(res.data.code, 'SERIES_IN_CASE');
  });
});

describe('Delete file', () => {
  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['series']);
  });

  test('requires force to delete a listed series and removes it from all My Lists', async () => {
    const dicomFileRepository = apiTest.dicomFileRepository;
    const uid = '222.333.444.555.666';
    const url = 'api/series/' + uid;
    const lists =
      apiTest.database.db.collection<ModelEntries['myList']>('myLists');
    await lists.updateMany(
      { resourceType: 'series' },
      { $push: { items: { resourceId: uid, createdAt: new Date() } } }
    );
    const series = await dicomFileRepository.getSeries(uid);
    const input = new Uint8Array('abcde'.split('').map(c => c.charCodeAt(0)));
    await series.save(1, input.buffer as ArrayBuffer);
    const blocked = await ax.dave.delete(url);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.data.code, 'IN_MY_LIST');
    assert.equal(blocked.data.error, "This series is in someone's my list.");
    assert.equal(await lists.countDocuments({ 'items.resourceId': uid }), 2);
    assert.equal((await dicomFileRepository.getSeries(uid)).images, '1');

    assert.equal((await ax.dave.delete(url + '?force=1')).status, 204);
    assert.equal(await lists.countDocuments({ 'items.resourceId': uid }), 0);
    assert.equal((await dicomFileRepository.getSeries(uid)).images, '');
  });

  test('returns 404 when deleting a nonexistent series', async () => {
    const res = await ax.dave.request({
      url: 'api/series/nonexistentSeries',
      method: 'delete'
    });
    assert.equal(res.status, 404);
  });
});

describe('search by my list', () => {
  const myListId = '01ez9knaakz9tgd2hpyceagj11'; // Dave's

  beforeEach(async () => {
    await setUpMongoFixture(apiTest.database.db, ['users']);
  });

  test('returns accessible series from the list', async () => {
    const res = await ax.dave.request({
      url: `api/series/list/${myListId}`,
      method: 'get'
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.items[0].myListIds, [myListId]);
    assert.equal(res.data.items.length, 1);
    assert.equal(res.data.items[0].patientInfo.patientName, 'Koume');
  });

  test('omits patient information when personalInfoView is disabled', async () => {
    await apiTest.database.db
      .collection('users')
      .updateOne(
        { userEmail: 'dave@example.com' },
        { $set: { 'preferences.personalInfoView': false } }
      );
    const res = await ax.dave.request({
      url: `api/series/list/${myListId}`,
      method: 'get'
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 1);
    assert.equal(res.data.items[0].patientInfo, undefined);
  });

  test('returns 404 for a nonexistent my list', async () => {
    const nonexistentId = '11111111111111111111111111';
    const res = await ax.dave.request({
      url: `api/series/list/${nonexistentId}`,
      method: 'get'
    });
    assert.equal(res.status, 404);
  });

  test('returns an empty list when the user lacks domain access', async () => {
    await apiTest.database.db
      .collection('users')
      .updateOne({ userEmail: 'dave@example.com' }, { $set: { groups: [] } });
    const res = await ax.dave.request({
      url: `api/series/list/${myListId}`,
      method: 'get'
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.items.length, 0);
  });

  test('returns 400 when the my list contains a different resource type', async () => {
    const caseMyListId = '01ezab6xqfac7hvm5s09yw1g1j';
    const res = await ax.dave.request({
      url: `api/series/list/${caseMyListId}`,
      method: 'get'
    });
    assert.equal(res.status, 400);
    assert.equal(res.data.error, 'This my list is not for series');
  });
});

describe('Export CS volume', () => {
  const download = (params: TestQueryParams, user: keyof typeof ax = 'bob') =>
    ax[user].get('api/series/export-cs-volume', {
      params,
      responseType: 'arraybuffer'
    });

  const readSeries = (files: Map<string, Uint8Array>) =>
    JSON.parse(new TextDecoder().decode(files.get('series.json')));

  for (const compressionFormat of ['tgz', 'zip'] as const) {
    test(`exports as ${compressionFormat}`, async () => {
      const res = await download({
        series: '111.222.333.444.777:1:5:2,222.222.333.444.777',
        compressionFormat
      });
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get('content-type'),
        compressionFormat === 'zip' ? 'application/zip' : 'application/gzip'
      );
      assert.match(
        res.headers.get('content-disposition') ?? '',
        compressionFormat === 'zip'
          ? /filename="111.222.333.444.777.zip"/
          : /filename="111.222.333.444.777.tar.gz"/
      );
      const files = await readArchive(
        compressionFormat,
        new Blob([res.data]).stream()
      );
      assert.equal(new TextDecoder().decode(files.get('dummy.txt')), 'abc');
      // The first range of the series without the range
      assert.deepEqual(readSeries(files), [
        {
          seriesUid: '111.222.333.444.777',
          partialVolumeDescriptor: { start: 1, end: 5, delta: 2 }
        },
        {
          seriesUid: '222.222.333.444.777',
          partialVolumeDescriptor: { start: 1, end: 236, delta: 1 }
        }
      ]);
    });
  }

  test('reports the progress', async () => {
    const issued = await ax.bob.post('api/progress', {});
    const { progressId } = issued.data;
    const sse = await ax.bob.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    const events = readFromStreamTillEnd(sse.data as Readable);
    const res = await download({ series: '111.222.333.444.777', progressId });
    assert.equal(res.status, 200);
    assert.match(
      await events,
      /event: finish\ndata: \{"message":"Exported 1 volume\(s\)."\}/
    );
  });

  test('reports an error before the download in the progress', async () => {
    const issued = await ax.bob.post('api/progress', {});
    const { progressId } = issued.data;
    const res = await download({ series: '111.222.333.444.555', progressId });
    assert.equal(res.status, 403);
    const sse = await ax.bob.get(`api/progress/${progressId}`, {
      responseType: 'stream'
    });
    assert.match(
      await readFromStreamTillEnd(sse.data as Readable),
      /event: error\ndata: \{"message":"You do not have permission to download/
    );
  });

  test('rejects series in an inaccessible domain', async () => {
    const res = await download({
      series: '111.222.333.444.777,111.222.333.444.555'
    });
    assert.equal(res.status, 403);
  });

  test('rejects a nonexistent series', async () => {
    const res = await download({ series: '9.9.9.9' });
    assert.equal(res.status, 404);
  });

  test('rejects invalid queries', async () => {
    const tooMany = Array(11).fill('111.222.333.444.777').join(',');
    for (const params of [
      {},
      { series: '' },
      { series: '111.222.333.444.777:1:2' },
      { series: '111.222.333.444.777:1:5:0' },
      { series: '111.222.333.444.777:1:x:1' },
      { series: '111.222.333.444.777:1:300:1' }, // out of the series
      { series: '111.222.333.444.777:1:1000000000:1' }, // huge
      { series: '111.222.333.444.777:5:1:1' }, // wrong direction
      { series: tooMany },
      { series: '111.222.333.444.777', compressionFormat: 'rar' },
      { series: '111.222.333.444.777', unknown: 1 }
    ]) {
      const res = await download(params);
      assert.equal(res.status, 400, JSON.stringify(params));
    }
  });

  test('rejects users without the privilege', async () => {
    const res = await download({ series: '111.222.333.444.555' }, 'frank');
    assert.equal(res.status, 403);
  });
});
