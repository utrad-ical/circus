import assert from 'node:assert/strict';
import { test } from 'node:test';
import dilation from './dilation.ts';
import erosion from './erosion.ts';

for (const { width, height, nSlices, values, expected } of [
  {
    width: 2,
    height: 2,
    nSlices: 1,
    values: [0, 1, 1, 1],
    expected: [10, 12, 13]
  },
  {
    width: 3,
    height: 2,
    nSlices: 2,
    values: [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1],
    expected: [4, 10, 12, 13, 14]
  }
]) {
  test(`dilation and erosion respect the origin of a ${width}×${height}×${nSlices} structure`, () => {
    const structure = {
      width,
      height,
      nSlices,
      array: Uint8Array.from(values)
    };
    const point = new Uint8Array(27);
    point[13] = 1; // Center of the 3×3×3 input.
    const stamp = new Uint8Array(27);
    for (const i of expected) stamp[i] = 1;

    assert.deepEqual(dilation(point, 3, 3, 3, structure), stamp);
    assert.deepEqual(erosion(stamp, 3, 3, 3, structure), point);
  });
}
