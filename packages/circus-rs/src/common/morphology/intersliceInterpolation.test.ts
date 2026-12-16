import assert from 'node:assert/strict';
import { test } from 'node:test';
import intersliceInterpolation from './intersliceInterpolation.ts';

test('Single preserves an identical L against every corner of the crop', () => {
  for (const x of [0, 4]) {
    for (const y of [0, 4]) {
      const shape = Uint8Array.from({ length: 25 }, (_, i) =>
        Number(i % 5 === x || Math.floor(i / 5) === y)
      );
      const input = new Uint8Array(75);
      input.set(shape);
      input.set(shape, 50);
      const output = intersliceInterpolation(input, 5, 5, 3, 'Single');
      assert.deepEqual(output, new Uint8Array([...shape, ...shape, ...shape]));
    }
  }
});

test('Single moves a cropped L across consecutive gaps without losing its tips', () => {
  const width = 9;
  const height = 5;
  const input = new Uint8Array(width * height * 5);
  const expected = new Uint8Array(input.length);
  for (let k = 0; k < 5; k++) {
    const start = k * width * height + k;
    for (let i = 0; i < 5; i++) {
      expected[start + i] = 1;
      expected[start + i * width] = 1;
    }
    if (k % 2 === 0) {
      const offset = k * width * height;
      input.set(expected.subarray(offset, offset + width * height), offset);
    }
  }
  assert.deepEqual(
    intersliceInterpolation(input, width, height, 5, 'Single'),
    expected
  );
});
