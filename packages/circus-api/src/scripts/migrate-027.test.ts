import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import {
  caseSearchFields,
  compileSearchQuery,
  parseSearchQuery,
  pluginJobSearchFields,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';
import { deleteAllCollections, usingMongo } from '../test/util-mongo.ts';
// @ts-expect-error The migrations are plain JavaScript without types
import * as migration from './migrations/027-search-presets-to-text.js';

const { conditionToQuery, up } = migration;

const check = (fields: any, condition: any, expected: string) => {
  const query = conditionToQuery(condition);
  assert.equal(query, expected);
  // The query can be read and used
  compileSearchQuery(parseSearchQuery(query), fields);
};

describe('conditionToQuery', () => {
  test('basic, series', () => {
    check(
      seriesSearchFields,
      {
        type: 'basic',
        basic: {
          modality: 'CT',
          seriesUid: '',
          seriesDescription: 'CHEST (CE)',
          patientId: '',
          patientName: 'YAMADA',
          age: { min: 40, max: 60 },
          sex: 'all',
          seriesDate: { from: [-7, 'day'], to: [0, 'day'] }
        },
        advanced: { $and: [] }
      },
      'modality:CT seriesDescription:"*CHEST (CE)*" patientName:*YAMADA* ' +
        'age:40..60 seriesDate:-7d..today'
    );
    check(
      seriesSearchFields,
      {
        type: 'basic',
        basic: {
          modality: 'all',
          age: { min: 20 },
          seriesDate: { from: '2026-01-01', to: null }
        }
      },
      'age:>=20 seriesDate:>=2026-01-01'
    );
    check(
      seriesSearchFields,
      {
        type: 'basic',
        basic: { age: { max: 9 }, seriesDate: { to: [-1, 'month'] } }
      },
      'age:<=9 seriesDate:<=-1mo'
    );
  });

  test('basic, cases with projects and tags', () => {
    check(
      caseSearchFields,
      {
        type: 'basic',
        projects: ['p1', 'p2'],
        basic: {
          caseId: 'abc',
          tags: ['todo', 'needs review'],
          createdAt: { from: [-1, 'year'], to: null }
        }
      },
      'caseId:*abc* tag:todo tag:"needs review" createdAt:>=-1y projectId:p1,p2'
    );
  });

  test('basic, plug-in jobs', () => {
    check(
      pluginJobSearchFields,
      {
        type: 'basic',
        basic: {
          pluginId: 'abc123',
          status: 'finished',
          sex: 'F',
          jobId: 'x*y'
        }
      },
      'pluginId:abc123 status:finished sex:F jobId:*x\\*y*'
    );
  });

  test('advanced, every operator', () => {
    check(
      seriesSearchFields,
      {
        type: 'advanced',
        advanced: {
          $and: [
            { keyName: 'modality', op: '==', value: 'CT' },
            { keyName: 'patientInfo.sex', op: '!=', value: 'M' },
            { keyName: 'patientInfo.age', op: '>=', value: 40 },
            { keyName: 'patientInfo.age', op: '<', value: 80 },
            { keyName: 'seriesDescription', op: '^=', value: 'HEAD' },
            { keyName: 'patientInfo.patientName', op: '$=', value: 'TARO' },
            { keyName: 'seriesUid', op: '*=', value: '1.2' },
            { keyName: 'seriesDate', op: '>', value: '2026-01-01' },
            { keyName: 'createdAt', op: '<=', value: [-3, 'month'] },
            {
              $or: [
                { keyName: 'modality', op: '==', value: 'MR' },
                {
                  $and: [
                    { keyName: 'patientInfo.age', op: '>', value: 60 },
                    { keyName: 'patientInfo.sex', op: '==', value: 'F' }
                  ]
                }
              ]
            }
          ]
        }
      },
      'modality:CT -sex:M age:>=40 age:<80 seriesDescription:HEAD* ' +
        'patientName:*TARO seriesUid:*1.2* seriesDate:>2026-01-01 ' +
        'createdAt:<=-3mo (modality:MR OR (age:>60 sex:F))'
    );
  });

  test('advanced, OR at the top and case tags', () => {
    check(
      caseSearchFields,
      {
        type: 'advanced',
        projects: ['p1'],
        advanced: {
          $or: [
            { keyName: 'tags', op: '==', value: 'todo' },
            { keyName: 'caseId', op: '==', value: 'c1' }
          ]
        }
      },
      '(tag:todo OR caseId:c1) projectId:p1'
    );
  });

  test('keeps what matched everything matching everything', () => {
    // Empty groups and values not chosen were no conditions
    assert.equal(
      conditionToQuery({ type: 'advanced', advanced: { $and: [] } }),
      ''
    );
    check(
      caseSearchFields,
      {
        type: 'advanced',
        advanced: {
          $and: [
            { keyName: 'caseId', op: '==', value: 'c1' },
            {
              $or: [{ keyName: 'tags', op: '==', value: 'todo' }, { $and: [] }]
            },
            { keyName: 'tags', op: '==' }
          ]
        }
      },
      'caseId:c1'
    );
    // "all" meant no condition only in the select boxes
    check(
      seriesSearchFields,
      { type: 'basic', basic: { modality: 'all', patientId: 'all' } },
      'patientId:*all*'
    );
  });

  test('rejects what it cannot read', () => {
    for (const condition of [
      null,
      { type: 'other' },
      {
        type: 'advanced',
        advanced: { $and: [{ keyName: 'x', op: '~', value: 1 }] }
      },
      { type: 'basic', basic: { seriesDate: { from: 'yesterday' } } }
    ])
      assert.throws(() => conditionToQuery(condition));
  });
});

const mongoPromise = usingMongo();
after(async () => (await mongoPromise).dispose());

test('rewrites the presets of the users, more than once safely', async () => {
  const { db } = (await mongoPromise).database;
  await deleteAllCollections(db);
  const users = db.collection('users');
  const basic = JSON.stringify({ type: 'basic', basic: { modality: 'CT' } });
  await users.insertMany([
    {
      userEmail: 'alice@example.com',
      preferences: {
        theme: 'mode_white',
        seriesSearchPresets: [
          { name: 'CT', condition: basic },
          { name: 'done', query: 'age:1' },
          { name: 'broken', condition: '{' }
        ],
        caseSearchPresets: []
      }
    },
    { userEmail: 'bob@example.com', preferences: {} }
  ]);

  const expected = [
    { name: 'CT', query: 'modality:CT' },
    { name: 'done', query: 'age:1' }
  ];
  const warn = console.warn;
  const warnings: string[] = [];
  console.warn = (message: string) => warnings.push(message);
  try {
    for (let i = 0; i < 2; i++) {
      await up(db);
      const alice = await users.findOne({ userEmail: 'alice@example.com' });
      assert.deepEqual(alice!.preferences.seriesSearchPresets, expected);
      assert.equal(alice!.preferences.theme, 'mode_white');
      assert.deepEqual(alice!.preferences.caseSearchPresets, []);
    }
  } finally {
    console.warn = warn;
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"broken"/);
});
