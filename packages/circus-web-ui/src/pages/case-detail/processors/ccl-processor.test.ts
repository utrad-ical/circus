import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankComponents } from './ccl-processor.ts';

const component = (start: number, end: number) => ({
  min: [start, 0, 0] as [number, number, number],
  max: [end, 0, 0] as [number, number, number],
  volume: end - start + 1
});

test('CCL ranks by size, preserves ties and merges the remaining bounding boxes', () => {
  const labelMap = Uint16Array.of(1, 0, 2, 2, 2, 0, 3, 0, 4);
  const groups = rankComponents(
    {
      labelMap,
      labelNum: 4,
      labels: [
        component(0, 8),
        component(0, 0),
        component(2, 4),
        component(6, 6),
        component(8, 8)
      ]
    },
    2
  );
  assert.deepEqual([...labelMap], [2, 0, 1, 1, 1, 0, 3, 0, 3]);
  assert.deepEqual(groups, [
    { name: 'largest CC', min: [2, 0, 0], max: [4, 0, 0] },
    { name: '2nd largest CC', min: [0, 0, 0], max: [0, 0, 0] },
    { name: 'remaining (2) CCs', min: [6, 0, 0], max: [8, 0, 0] }
  ]);
});

test('CCL keeps the ordinal of a single extra component', () => {
  const groups = rankComponents(
    {
      labelMap: Uint8Array.of(1, 0, 2),
      labelNum: 2,
      labels: [component(1, 1), component(0, 0), component(2, 2)]
    },
    1
  );
  assert.equal(groups[1].name, '2nd largest CC');
});

test('CCL produces no labels for an empty mask', () => {
  assert.deepEqual(
    rankComponents(
      {
        labelMap: Uint8Array.of(0),
        labelNum: 0,
        labels: [component(0, 0)]
      },
      1
    ),
    []
  );
});
