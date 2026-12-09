import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { SearchNode } from './ast.ts';
import { searchNode } from './ast.ts';
import { parseSearchQuery, SearchQueryError } from './parse.ts';
import { printSearchQuery } from './print.ts';

const match = (key: string, ...values: string[][]): SearchNode => ({
  type: 'term',
  key,
  op: 'match',
  values
});

describe('parseSearchQuery', () => {
  const cases: [string, SearchNode | null][] = [
    ['', null],
    ['   ', null],
    ['modality:CT', match('modality', ['CT'])],
    ['modality:CT,MR', match('modality', ['CT'], ['MR'])],
    ['patientName:JOHN*', match('patientName', ['JOHN', ''])],
    ['patientName:*SMITH', match('patientName', ['', 'SMITH'])],
    ['patientName:*JO*', match('patientName', ['', 'JO', ''])],
    ['patientName:J*N', match('patientName', ['J', 'N'])],
    ['patientName:*', match('patientName', ['', ''])],
    ['a:A\\*B', match('a', ['A*B'])],
    ['a:"JOHN S*"', match('a', ['JOHN S', ''])],
    ['a:"A\\*B"', match('a', ['A*B'])],
    ['a:"x\\"y\\\\z"', match('a', ['x"y\\z'])],
    ['a:""', match('a', [''])],
    ['tag:"ho ge","fo o"', match('tag', ['ho ge'], ['fo o'])],
    ['tag:"ho ge,fo o"', match('tag', ['ho ge,fo o'])],
    ['tag:urgent,"needs review"', match('tag', ['urgent'], ['needs review'])],
    ['a:"x..y"', match('a', ['x..y'])],
    ['a:"(x)"', match('a', ['(x)'])],
    ['a:x:y', match('a', ['x:y'])],
    ['a:-7d', match('a', ['-7d'])],
    ['uid:1.2.840.10008', match('uid', ['1.2.840.10008'])],
    ['age:>=40', { type: 'term', key: 'age', op: '>=', value: '40' }],
    ['age:>40', { type: 'term', key: 'age', op: '>', value: '40' }],
    ['age:<=40', { type: 'term', key: 'age', op: '<=', value: '40' }],
    ['age:<40', { type: 'term', key: 'age', op: '<', value: '40' }],
    ['age:1..3', { type: 'term', key: 'age', op: 'range', min: '1', max: '3' }],
    ['age:1..', { type: 'term', key: 'age', op: '>=', value: '1' }],
    ['age:..3', { type: 'term', key: 'age', op: '<=', value: '3' }],
    [
      'd:-7d..today',
      { type: 'term', key: 'd', op: 'range', min: '-7d', max: 'today' }
    ],
    [
      'd:2026-01-01..2026-03-31',
      {
        type: 'term',
        key: 'd',
        op: 'range',
        min: '2026-01-01',
        max: '2026-03-31'
      }
    ],
    [
      'a:x b:y',
      { type: 'and', operands: [match('a', ['x']), match('b', ['y'])] }
    ],
    [
      'a:x AND b:y',
      { type: 'and', operands: [match('a', ['x']), match('b', ['y'])] }
    ],
    [
      'a:x OR b:y',
      { type: 'or', operands: [match('a', ['x']), match('b', ['y'])] }
    ],
    [
      'a:x b:y OR c:z',
      {
        type: 'or',
        operands: [
          { type: 'and', operands: [match('a', ['x']), match('b', ['y'])] },
          match('c', ['z'])
        ]
      }
    ],
    [
      'a:x (b:y OR c:z)',
      {
        type: 'and',
        operands: [
          match('a', ['x']),
          { type: 'or', operands: [match('b', ['y']), match('c', ['z'])] }
        ]
      }
    ],
    [
      '(a:x b:y) c:z',
      {
        type: 'and',
        operands: [match('a', ['x']), match('b', ['y']), match('c', ['z'])]
      }
    ],
    ['((a:x))', match('a', ['x'])],
    ['-a:x', { type: 'not', operand: match('a', ['x']) }],
    [
      '-(a:x OR b:y)',
      {
        type: 'not',
        operand: {
          type: 'or',
          operands: [match('a', ['x']), match('b', ['y'])]
        }
      }
    ],
    [
      '(modality:CT OR modality:MR) -sex:O',
      {
        type: 'and',
        operands: [
          {
            type: 'or',
            operands: [match('modality', ['CT']), match('modality', ['MR'])]
          },
          { type: 'not', operand: match('sex', ['O']) }
        ]
      }
    ],
    ['  a:x  ', match('a', ['x'])],
    // Lowercase words are not keywords
    ['a:or', match('a', ['or'])],
    ['a:OR', match('a', ['OR'])],
    ['ANDROID:x', match('ANDROID', ['x'])],
    [
      'ORDER:x OR(a:y)',
      { type: 'or', operands: [match('ORDER', ['x']), match('a', ['y'])] }
    ],
    ['((a:x) )', match('a', ['x'])]
  ];

  for (const [text, expected] of cases) {
    test(text || '(empty)', () => {
      assert.deepEqual(parseSearchQuery(text), expected);
    });
  }

  const errors: [string, number][] = [
    ['JOHN', 0],
    ['a', 0],
    ['a :x', 1],
    ['a: x', 2],
    ['a:', 2],
    ['a:x,', 4],
    ['a:x, b', 4],
    ['a:"x', 2],
    ['a:x\\', 3],
    ['(a:x', 0],
    ['a:x)', 3],
    ['()', 0],
    ['-', 1],
    ['- a:x', 1],
    ['a:x OR', 6],
    ['a:x AND', 7],
    ['AND a:x', 0],
    ['a:x(b:y)', 3],
    ['a:"x"y', 5],
    ['age:>4*', 6],
    ['age:>123*', 8],
    ['age:"1\\*2*"..3', 9],
    ['age:1*..3', 5],
    ['age:>1..3', 6],
    ['a:x,y..z', 5],
    ['age:1..3..5', 8],
    ['1a:x', 0],
    ['(a:x)b:y', 5],
    ['(a:x)(b:y)', 5],
    ['-(a:x)b:y', 6],
    ['(a:x OR)', 7],
    ['(a:x AND)', 8]
  ];

  for (const [text, position] of errors) {
    test(`error: ${text}`, () => {
      assert.throws(
        () => parseSearchQuery(text),
        (err: unknown) => {
          assert.ok(err instanceof SearchQueryError);
          assert.equal(err.position, position, err.message);
          return true;
        }
      );
    });
  }
});

describe('printSearchQuery', () => {
  const cases: [SearchNode | null, string][] = [
    [null, ''],
    [match('a', ['x']), 'a:x'],
    [match('a', ['x'], ['y']), 'a:x,y'],
    [match('a', ['J', 'N']), 'a:J*N'],
    [match('a', ['A*B']), 'a:A\\*B'],
    [match('a', ['x y', '']), 'a:"x y*"'],
    [match('a', ['']), 'a:""'],
    [match('a', ['x..y']), 'a:"x..y"'],
    [match('a', ['>5']), 'a:">5"'],
    [match('a', ['x"y\\z']), 'a:x\\"y\\\\z'],
    [{ type: 'term', key: 'a', op: '>', value: '=5' }, 'a:>"=5"'],
    [{ type: 'term', key: 'a', op: 'range', min: '1', max: '3' }, 'a:1..3'],
    [
      {
        type: 'and',
        operands: [
          { type: 'or', operands: [match('a', ['x']), match('b', ['y'])] },
          { type: 'not', operand: match('c', ['z']) }
        ]
      },
      '(a:x OR b:y) -c:z'
    ],
    [
      {
        type: 'not',
        operand: {
          type: 'and',
          operands: [match('a', ['x']), match('b', ['y'])]
        }
      },
      '-(a:x b:y)'
    ],
    [
      {
        type: 'or',
        operands: [
          { type: 'and', operands: [match('a', ['x']), match('b', ['y'])] },
          match('c', ['z'])
        ]
      },
      'a:x b:y OR c:z'
    ]
  ];

  for (const [node, expected] of cases) {
    test(expected || '(empty)', () => {
      assert.equal(printSearchQuery(node), expected);
    });
  }
});

describe('round trip', () => {
  // Texts in the fixed form, which `print` gives back as they are
  const texts = [
    'modality:CT,MR -sex:O age:40..60',
    'patientName:"JOHN S*" OR patientId:00123 seriesDate:>=-7d',
    'tag:urgent,"needs review" -(a:x OR b:"(y)")',
    'a:\\*\\\\\\" b:"" c:"x..y" d:"<1" e:>"=1"',
    '--a:x b:*JO*'
  ];
  for (const text of texts) {
    test(text, () => {
      const node = parseSearchQuery(text);
      assert.ok(searchNode.safeParse(node).success);
      assert.equal(printSearchQuery(node), text);
      assert.deepEqual(parseSearchQuery(printSearchQuery(node)), node);
    });
  }

  test('awkward values survive printing', () => {
    const values = [
      '',
      ' ',
      '"',
      '\\',
      '*',
      '..',
      '.',
      ',',
      '(',
      ')',
      '<',
      '>',
      '=',
      'a b',
      '-x',
      'AND',
      'OR',
      ':',
      '\t',
      '日本語'
    ];
    for (const v of values) {
      for (const node of [
        match('k', [v]),
        match('k', [v, v]),
        { type: 'term', key: 'k', op: '<', value: v } as SearchNode,
        { type: 'term', key: 'k', op: 'range', min: v, max: v } as SearchNode
      ]) {
        const text = printSearchQuery(node);
        assert.deepEqual(parseSearchQuery(text), node, JSON.stringify(text));
      }
    }
  });
});

describe('searchNode', () => {
  test('rejects nested operands of the same type', () => {
    const nested = {
      type: 'and',
      operands: [
        { type: 'and', operands: [match('a', ['x']), match('b', ['y'])] },
        match('c', ['z'])
      ]
    };
    assert.equal(searchNode.safeParse(nested).success, false);
  });

  test('rejects keys that cannot be written', () => {
    assert.equal(searchNode.safeParse(match('a.b', ['x'])).success, false);
  });
});
