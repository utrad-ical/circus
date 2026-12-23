import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillHoles, processSlices } from './sliceProcessing.ts';

const input = Uint8Array.from({ length: 24 }, (_, i) => i);
for (const [orientation, dimensions, firstSlice] of [
  ['Axial', [2, 3, 4], [0, 1, 2, 3, 4, 5]],
  ['Coronal', [4, 2, 3], [0, 6, 12, 18, 1, 7, 13, 19]],
  ['Sagital', [3, 4, 2], [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]]
] as const) {
  test(`${orientation} slices use the correct axes and restore voxel positions`, () => {
    const result = processSlices(
      input,
      [2, 3, 4],
      orientation,
      (data, ...size) => {
        assert.deepEqual(size, dimensions);
        assert.deepEqual([...data.slice(0, firstSlice.length)], firstSlice);
        return data.map(v => v + 1);
      }
    );
    assert.deepEqual(
      result,
      input.map(v => v + 1)
    );
  });
}

test('2D coronal filling forwards the configured tentative label limit', () => {
  const result = fillHoles(
    input,
    [2, 3, 4],
    { dimension: 2, neighbors: 4, orientation: 'Coronal', bufferSize: 37 },
    (data, ...args) => {
      assert.deepEqual(args, [4, 2, 3, 4, 37]);
      return { result: data, holeVolume: 0, holeNum: 0 };
    }
  );
  assert.deepEqual(result, input);
});

test('3D filling ignores the previous 2D orientation', () => {
  fillHoles(
    input,
    [2, 3, 4],
    { dimension: 3, neighbors: 26, orientation: 'Coronal', bufferSize: 43 },
    (data, ...args) => {
      assert.deepEqual(args, [2, 3, 4, 26, 43]);
      assert.deepEqual(data, input);
      return { result: data, holeVolume: 0, holeNum: 0 };
    }
  );
});
