import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commandDeps, runCommand } from '../test/command.ts';
import seriesSearchArgs from './series-search.args.ts';
import seriesSearch from './series-search.ts';
import caseSearchArgs from './case-search.args.ts';
import caseSearch from './case-search.ts';

const fixtureSeries = {
  seriesUid: '1.2.3',
  modality: 'CT',
  seriesDate: '2026-01-31T12:00:00.000Z',
  seriesDescription: 'Chest',
  createdAt: '2026-02-01T00:00:00.000Z'
};

const run = async (
  args: string[],
  response: object = { items: [fixtureSeries], totalItems: 21, page: 2 },
  configure = seriesSearchArgs,
  action = seriesSearch
) => {
  const urls: string[] = [];
  const deps = commandDeps({
    getFetch: () => async resource => {
      urls.push(resource);
      return Response.json(response);
    }
  });
  await runCommand('x', configure, action, args, deps);
  return urls;
};

test('sends the condition and the options', async t => {
  const log = t.mock.method(console, 'log', () => {});
  const urls = await run([
    '-modality:x -seriesUid:1 -patientId:2 age:40..60',
    '--sort',
    '-age',
    '--limit',
    '20',
    '--page',
    '2'
  ]);
  assert.equal(urls.length, 1);
  const url = new URL(urls[0], 'http://localhost/');
  assert.equal(url.pathname, '/series');
  assert.deepEqual(JSON.parse(url.searchParams.get('filter')!), {
    $and: [
      { $nor: [{ modality: 'x' }] },
      { $nor: [{ seriesUid: '1' }] },
      { $nor: [{ 'patientInfo.patientId': '2' }] },
      { 'patientInfo.age': { $gte: 40, $lte: 60 } }
    ]
  });
  assert.equal(url.searchParams.get('sort'), '{"patientInfo.age":-1}');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(url.searchParams.get('page'), '2');
  const output = log.mock.calls.map(c => String(c.arguments[0])).join('\n');
  assert.match(output, /1\.2\.3\s+CT\s+2026-01-31\s+Chest/);
  assert.match(output, /21-21 of 21/);
});

test('lists all without a condition', async t => {
  t.mock.method(console, 'log', () => {});
  assert.deepEqual(await run([]), ['series']);
});

test('prints IDs', async t => {
  const output = t.mock.method(process.stdout, 'write', () => true);
  await run(
    ['tag:done', '--ids'],
    { items: [{ caseId: 'c1' }, { caseId: 'c2' }], totalItems: 2, page: 1 },
    caseSearchArgs,
    caseSearch
  );
  assert.deepEqual(
    output.mock.calls.map(c => c.arguments[0]).join(''),
    'c1\nc2\n'
  );
});

test('checks fields and values before sending', async () => {
  await assert.rejects(
    () => run(['--sort', 'cretaedAt']),
    /Unknown sort field/
  );
  await assert.rejects(() => run(['--sort', '--ids']), /Unknown sort field/);
  await assert.rejects(
    () => run(['--sort', 'addedToListAt']),
    /requires --mylist/
  );
  await assert.rejects(() => run(['foo:1']), /"foo" cannot be searched/);
  await assert.rejects(() => run(['age:abc']), /is not a number/);
});

test('checks the condition before sending it', async () => {
  await assert.rejects(
    () => run(['modality:CT age: 40']),
    (err: Error) => {
      assert.match(err.message, /Remove the space after ":"/);
      const text = 'modality:CT age: 40';
      const mark = ' '.repeat(text.indexOf(': 4') + 1) + '^';
      assert.ok(err.message.endsWith(`\n  ${text}\n  ${mark}`), err.message);
      return true;
    }
  );
});

test('rejects unknown options and extra arguments', async () => {
  await assert.rejects(() => run(['--limt']), /Unknown option: --limt/);
  await assert.rejects(
    () => run(['modality:CT', 'age:40']),
    /too many arguments/
  );
});

test('all pages keep the list, filter and stable sort across tied timestamps', async t => {
  const output = t.mock.method(process.stdout, 'write', () => true);
  const pages: number[] = [];
  const deps = commandDeps({
    getFetch: () => async path => {
      const url = new URL(path, 'http://localhost/');
      assert.equal(url.pathname, '/series/list/l1');
      assert.equal(
        url.searchParams.get('sort'),
        '{"addedToListAt":-1,"seriesUid":1}'
      );
      assert.equal(url.searchParams.get('filter'), '{"modality":"CT"}');
      const page = Number(url.searchParams.get('page'));
      pages.push(page);
      return Response.json({
        page,
        totalItems: 3,
        items: (page === 1 ? ['1', '2'] : ['3']).map(seriesUid => ({
          seriesUid
        }))
      });
    }
  });
  await runCommand(
    'series',
    seriesSearchArgs,
    seriesSearch,
    ['modality:CT', '--mylist', 'l1', '--all', '--ids', '--limit', '2'],
    deps
  );
  assert.deepEqual(pages, [1, 2]);
  assert.deepEqual(
    output.mock.calls.map(c => c.arguments[0]).join(''),
    '1\n2\n3\n'
  );
});
