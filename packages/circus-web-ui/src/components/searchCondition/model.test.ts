import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  parseSearchQuery,
  printSearchQuery,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';
import {
  chipsToNode,
  describeTerm,
  draftToItem,
  itemToDraft,
  newDraft,
  nodeToChips,
  type UiFields
} from './model.ts';

const fields: UiFields = [
  {
    key: 'modality',
    label: 'Modality',
    category: 'Series',
    kind: 'select',
    options: { CT: 'CT', MR: 'MR' }
  },
  {
    key: 'seriesDescription',
    label: 'Description',
    category: 'Series',
    kind: 'text',
    defaultMode: 'contains'
  },
  { key: 'age', label: 'Age', category: 'Patient', kind: 'number' },
  { key: 'seriesDate', label: 'Series date', category: 'Series', kind: 'date' },
  {
    key: 'sex',
    label: 'Sex',
    category: 'Patient',
    kind: 'select',
    options: { F: 'Female', M: 'Male', O: 'Other' }
  }
];

const chipsOf = (text: string) => nodeToChips(parseSearchQuery(text), fields);
const kinds = (text: string) => chipsOf(text).map(c => c.kind);

describe('nodeToChips', () => {
  test('splits the top-level AND', () => {
    assert.deepEqual(kinds(''), []);
    assert.deepEqual(kinds('modality:CT'), ['term']);
    assert.deepEqual(
      kinds('modality:CT,MR -sex:M age:40..60 seriesDate:>=-7d'),
      ['term', 'term', 'term', 'term']
    );
  });

  test('makes groups of one level', () => {
    assert.deepEqual(kinds('(modality:CT OR age:>60) -(sex:M age:<20)'), [
      'group',
      'group'
    ]);
    const [g] = chipsOf('-(modality:CT OR -sex:F)');
    assert.equal(g.kind, 'group');
    assert.ok(g.kind === 'group' && g.negated && g.op === 'or');
    assert.ok(g.kind === 'group' && g.items[1].negated);
  });

  test('leaves what the editors cannot show as text', () => {
    for (const text of [
      'modality:C*', // wildcard on a select field
      'modality:SR', // not an option
      'foo:1', // unknown field
      'seriesDescription:A*B', // a pattern with * inside
      'seriesDescription:*A*,B', // mixed ways of matching
      'seriesDescription:"a,b"', // comma in a value
      'age:1,2', // several numbers
      'age:x', // not a number
      'seriesDate:yesterday', // not a date
      '(modality:CT OR (age:1 sex:M))' // nested groups
    ]) {
      assert.deepEqual(kinds(text), ['text'], text);
    }
  });

  test('round trip through chips', () => {
    for (const text of [
      'modality:CT,MR -sex:M age:40..60',
      '(modality:CT OR age:>60) -(sex:M age:<20) seriesDescription:*CHEST*',
      'foo:1 (modality:CT OR (age:1 sex:M)) seriesDate:2026-01-01..today'
    ]) {
      // The printer drops parentheses that are not needed
      const node = parseSearchQuery(text);
      assert.deepEqual(chipsToNode(nodeToChips(node, fields)), node);
    }
  });

  test('drops empty groups and unwraps groups of one', () => {
    assert.equal(
      chipsToNode([{ kind: 'group', op: 'or', items: [], negated: false }]),
      null
    );
    const one = chipsToNode([
      {
        kind: 'group',
        op: 'or',
        negated: true,
        items: [
          {
            term: { type: 'term', key: 'age', op: '>', value: '1' },
            negated: false
          }
        ]
      }
    ]);
    assert.equal(printSearchQuery(one), '-age:>1');
  });
});

describe('drafts', () => {
  const field = (key: string) => fields.find(f => f.key === key)!;
  const roundTrip = (text: string) => {
    const [chip] = chipsOf(text);
    assert.equal(chip.kind, 'term', text);
    if (chip.kind !== 'term') return;
    const f = field(chip.term.key);
    const item = draftToItem(itemToDraft(chip, f), f, seriesSearchFields);
    assert.notEqual(typeof item, 'string', text);
    assert.equal(
      printSearchQuery(chipsToNode([{ kind: 'term', ...(item as any) }])),
      text
    );
  };

  test('round trip through drafts', () => {
    for (const text of [
      'seriesDescription:CHEST,LUNG',
      'seriesDescription:*CHEST*',
      'seriesDescription:CH*',
      '-seriesDescription:*ST',
      'modality:CT,MR',
      'sex:F',
      'age:40',
      'age:>=40',
      'age:40..60',
      'seriesDate:today',
      'seriesDate:>=-7d',
      'seriesDate:2026-01-01..2026-03-31'
    ])
      roundTrip(text);
  });

  test('reports what is missing or wrong', () => {
    const text = { ...newDraft(field('seriesDescription')), text: ' , ' };
    assert.equal(
      draftToItem(text, field('seriesDescription'), seriesSearchFields),
      'Enter a value.'
    );
    const select = newDraft(field('modality'));
    assert.equal(
      draftToItem(select, field('modality'), seriesSearchFields),
      'Choose at least one.'
    );
    const age = { ...newDraft(field('age')), a: 'abc' };
    assert.match(
      draftToItem(age, field('age'), seriesSearchFields) as string,
      /not a number/
    );
  });

  test('date ranges may be open on one side', () => {
    roundTrip('seriesDate:<=2026-01-01');
    const [chip] = chipsOf('seriesDate:>=-7d');
    const draft = itemToDraft(chip as any, field('seriesDate'));
    assert.deepEqual([draft.op, draft.a, draft.b], ['between', '-7d', '']);
    assert.equal(newDraft(field('seriesDate')).op, 'between');
  });

  test('new text drafts use the default way of matching', () => {
    assert.equal(newDraft(field('seriesDescription')).mode, 'contains');
    assert.equal(newDraft(field('age')).mode, 'exact');
  });
});

describe('describeTerm', () => {
  const describeText = (text: string) => {
    const node = parseSearchQuery(text);
    return describeTerm(node as any, fields);
  };
  test('uses captions', () => {
    assert.deepEqual(describeText('sex:F,M'), {
      field: 'Sex',
      op: 'is',
      value: 'Female, Male'
    });
    assert.deepEqual(describeText('seriesDescription:*A*'), {
      field: 'Description',
      op: 'contains',
      value: 'A'
    });
    assert.deepEqual(describeText('age:>=40'), {
      field: 'Age',
      op: '≥',
      value: '40'
    });
    assert.deepEqual(describeText('seriesDate:-7d..today'), {
      field: 'Series date',
      op: 'between',
      value: '7 days ago and today'
    });
  });
});
