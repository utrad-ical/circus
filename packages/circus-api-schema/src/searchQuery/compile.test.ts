import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseSearchQuery } from './parse.ts';
import type { SearchFields } from './compile.ts';
import {
  compileSearchQuery,
  SearchConditionError,
  dayRange
} from './compile.ts';

const fields: SearchFields = {
  name: { path: 'patientInfo.patientName', type: 'text' },
  age: { path: 'patientInfo.age', type: 'number' },
  sex: { path: 'patientInfo.sex', type: 'choice', options: ['F', 'M', 'O'] },
  date: { path: 'seriesDate', type: 'date' },
  tag: { path: 'tags', type: 'textArray' }
};

// The local time; the results do not depend on the time zone
const now = new Date(2026, 11, 9, 15, 30);
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

const compile = (text: string) =>
  compileSearchQuery(parseSearchQuery(text), fields, now);

const regex = (pattern: string) => ({ $regex: pattern });
const date = (y: number, m: number, d: number) => ({
  $date: day(y, m, d).toISOString()
});

describe('compileSearchQuery', () => {
  test('empty condition', () => {
    assert.deepEqual(compile(''), {});
  });

  test('text', () => {
    assert.deepEqual(compile('name:JOHN'), {
      'patientInfo.patientName': 'JOHN'
    });
    assert.deepEqual(compile('name:JOHN,MARY'), {
      'patientInfo.patientName': { $in: ['JOHN', 'MARY'] }
    });
    assert.deepEqual(compile('name:JOHN*'), {
      'patientInfo.patientName': regex('^JOHN[\\s\\S]*\\z')
    });
    assert.deepEqual(compile('name:*J.N*,MARY'), {
      'patientInfo.patientName': {
        $in: [regex('^[\\s\\S]*J\\.N[\\s\\S]*\\z'), 'MARY']
      }
    });
    assert.deepEqual(compile('name:"a\\*(b)*"'), {
      'patientInfo.patientName': regex('^a\\*\\(b\\)[\\s\\S]*\\z')
    });
  });

  test('text array', () => {
    assert.deepEqual(compile('tag:"needs review",done'), {
      tags: { $in: ['needs review', 'done'] }
    });
  });

  test('choice', () => {
    assert.deepEqual(compile('sex:M'), { 'patientInfo.sex': 'M' });
    assert.throws(() => compile('sex:X'), SearchConditionError);
    assert.throws(() => compile('sex:m'), SearchConditionError);
    assert.throws(() => compile('sex:M*'), SearchConditionError);
  });

  test('number', () => {
    assert.deepEqual(compile('age:40'), { 'patientInfo.age': 40 });
    assert.deepEqual(compile('age:-1'), { 'patientInfo.age': -1 });
    assert.deepEqual(compile('age:40,50.5'), {
      'patientInfo.age': { $in: [40, 50.5] }
    });
    assert.deepEqual(compile('age:>40'), { 'patientInfo.age': { $gt: 40 } });
    assert.deepEqual(compile('age:<=40'), {
      'patientInfo.age': { $lte: 40 }
    });
    assert.deepEqual(compile('age:40..60'), {
      'patientInfo.age': { $gte: 40, $lte: 60 }
    });
    assert.deepEqual(compile('age:40..'), { 'patientInfo.age': { $gte: 40 } });
    for (const text of [
      'age:abc',
      'age:""',
      'age:4*',
      'age:1..x',
      'age:1e3',
      'age:0x10',
      'age:" 5"',
      'age:1e-999',
      'age:Infinity',
      'age:.5',
      'age:5.'
    ])
      assert.throws(() => compile(text), SearchConditionError, text);
  });

  test('date', () => {
    assert.deepEqual(compile('date:2026-01-31'), {
      seriesDate: { $gte: date(2026, 1, 31), $lt: date(2026, 2, 1) }
    });
    assert.deepEqual(compile('date:2026-01-01..2026-01-31'), {
      seriesDate: { $gte: date(2026, 1, 1), $lt: date(2026, 2, 1) }
    });
    assert.deepEqual(compile('date:>2026-01-31'), {
      seriesDate: { $gte: date(2026, 2, 1) }
    });
    assert.deepEqual(compile('date:>=2026-01-31'), {
      seriesDate: { $gte: date(2026, 1, 31) }
    });
    assert.deepEqual(compile('date:<2026-01-31'), {
      seriesDate: { $lt: date(2026, 1, 31) }
    });
    assert.deepEqual(compile('date:<=2026-01-31'), {
      seriesDate: { $lt: date(2026, 2, 1) }
    });
    assert.deepEqual(compile('date:2026-01-01,2026-01-03'), {
      $or: [
        { seriesDate: { $gte: date(2026, 1, 1), $lt: date(2026, 1, 2) } },
        { seriesDate: { $gte: date(2026, 1, 3), $lt: date(2026, 1, 4) } }
      ]
    });
    for (const text of ['date:2026-02-30', 'date:2026/01/01', 'date:x*'])
      assert.throws(() => compile(text), SearchConditionError, text);
  });

  test('relative dates', () => {
    assert.deepEqual(dayRange('d', 'today', now).start, day(2026, 12, 9));
    assert.deepEqual(dayRange('d', '-7d', now).start, day(2026, 12, 2));
    assert.deepEqual(dayRange('d', '-2w', now).start, day(2026, 11, 25));
    assert.deepEqual(dayRange('d', '-3mo', now).start, day(2026, 9, 9));
    assert.deepEqual(dayRange('d', '-1y', now).start, day(2025, 12, 9));
    assert.deepEqual(dayRange('d', '+1d', now).start, day(2026, 12, 10));
    assert.deepEqual(compile('date:-7d..today'), {
      seriesDate: { $gte: date(2026, 12, 2), $lt: date(2026, 12, 10) }
    });
    for (const text of ['7d', '-7', '-7m', 'yesterday'])
      assert.throws(() => dayRange('d', text, now), SearchConditionError);
  });

  test('days at the ends of months and years', () => {
    const at = (y: number, m: number, d: number, value: string) =>
      dayRange('d', value, new Date(y, m - 1, d, 12)).start;
    assert.deepEqual(at(2026, 3, 31, '-1mo'), day(2026, 2, 28));
    assert.deepEqual(at(2024, 3, 31, '-1mo'), day(2024, 2, 29));
    assert.deepEqual(at(2024, 2, 29, '-1y'), day(2023, 2, 28));
    assert.deepEqual(at(2026, 1, 31, '+1mo'), day(2026, 2, 28));
    assert.deepEqual(at(2026, 1, 1, '-1d'), day(2025, 12, 31));
    assert.deepEqual(at(2026, 1, 15, '-13mo'), day(2024, 12, 15));
    assert.deepEqual(dayRange('d', '2024-02-29').start, day(2024, 2, 29));
    for (const text of [
      '2023-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '0999-12-31',
      '9999-12-31',
      '-9999999d'
    ])
      assert.throws(() => dayRange('d', text, now), SearchConditionError, text);
  });

  test('and, or, not', () => {
    assert.deepEqual(compile('sex:M (age:<20 OR age:>60) -name:X*'), {
      $and: [
        { 'patientInfo.sex': 'M' },
        {
          $or: [
            { 'patientInfo.age': { $lt: 20 } },
            { 'patientInfo.age': { $gt: 60 } }
          ]
        },
        { $nor: [{ 'patientInfo.patientName': regex('^X[\\s\\S]*\\z') }] }
      ]
    });
  });

  test('unknown fields and wrong uses', () => {
    for (const text of [
      'foo:1',
      'constructor:1',
      'name:>A',
      'name:A..B',
      'tag:>a'
    ])
      assert.throws(() => compile(text), SearchConditionError, text);
  });
});
