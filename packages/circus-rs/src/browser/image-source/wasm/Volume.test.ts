import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileMpr } from '../../../../assembly/build.ts';
import RawData from '../../../common/RawData.ts';
import type { Vector3D } from '../../../common/geometry/index.ts';
import { applyWindow } from '../../../common/pixel.ts';
import Volume from './Volume.ts';

const module = new WebAssembly.Module(await compileMpr());
const voxelCount: Vector3D = [11, 7, 5];
const voxelSize: Vector3D = [0.8, 0.8, 2.5];
const metadata = { voxelCount, voxelSize, mode: '3d' as const };

for (const pixelFormat of ['int16', 'uint16', 'int8', 'uint8'] as const) {
  test(
    'MPR samples the same voxels as RawData at pixel centers (' +
      pixelFormat +
      ')',
    () => {
      const src = new RawData(voxelCount, pixelFormat);
      const volume = new Volume(module, { ...metadata, pixelFormat });
      const { minLevel, maxLevel } = src.getPixelFormatInfo();
      const level = (maxLevel + minLevel + 1) / 2;
      const width = maxLevel - minLevel + 1;
      src.fillAll(
        (x, y, z) => minLevel + (((x * 71 + y * 37 + z * 101) * 2371) % width)
      );
      for (const i of [3, 1, 4, 2, 0]) volume.insert(i, src.getSingleImage(i));
      const views = [
        [
          [0, 0, 2.5],
          [11, 0, 0],
          [0, 7, 0]
        ],
        [
          [0, 0, 1.25],
          [11, 0, 0],
          [0, 7, 0]
        ],
        [
          [1.5, 7, 5],
          [0, -7, 0],
          [0, 0, -5]
        ],
        [
          [1, 1, 1],
          [6, 1, 1],
          [1, 3, 1]
        ],
        [
          [0, 2.25, 5],
          [11, 0, 0],
          [0, 0, -5]
        ],
        [
          [4.75, -1, 0],
          [0, 9, 0],
          [0, 0, 5]
        ],
        [
          [0.125, 0.25, 1],
          [9, 0, 3],
          [-1, 6, 3]
        ],
        [
          [0.5, 0.5, 5],
          [11, 0, 0],
          [0, 7, 0]
        ],
        [
          [12, 8, 0.12],
          [-13, 0, 0],
          [0, -9, 0]
        ]
      ];
      for (const [origin, xAxis, yAxis] of views) {
        for (const linear of [false, true]) {
          for (const [cols, rows] of [
            [11, 7],
            [20, 16],
            [97, 13]
          ]) {
            const rgba = new Uint8Array(
              volume.render({
                section: { origin, xAxis, yAxis },
                resolution: [cols, rows],
                window: { width, level },
                linear
              })
            );
            const expected = new Uint8Array(cols * rows * 4);
            for (let j = 0; j < rows; j++)
              for (let i = 0; i < cols; i++) {
                const p = origin.map(
                  (o, d) =>
                    o +
                    (j + 0.5) * (yAxis[d] / rows) +
                    (i + 0.5) * (xAxis[d] / cols)
                ) as Vector3D;
                const value = linear
                  ? src.getPixelWithInterpolation(...p)
                  : src.getPixelNearestNeighbor(...p);
                const gray =
                  value === undefined ? 0 : applyWindow(width, level, value);
                expected.set([gray, gray, gray, 255], (j * cols + i) * 4);
              }
            assert.deepEqual(rgba, expected);
          }
        }
      }
    }
  );
}

test('progressive MPR handles missing slices, memory growth and window changes', () => {
  const volume = new Volume(module, {
    ...metadata,
    voxelCount: [1, 1, 2],
    pixelFormat: 'int16'
  });
  const section = { origin: [0, 0, 0.5], xAxis: [1, 0, 0], yAxis: [0, 1, 0] };
  const render = (level: number, size = 1, linear = false) =>
    new Uint8Array(
      volume.render({
        section,
        resolution: [size, size],
        linear,
        window: { width: 200, level }
      })
    )[0];
  const slice = new Int16Array([42]).buffer;
  assert.throws(() => volume.insert(2, slice), RangeError);
  assert.throws(() => volume.insert(0, new ArrayBuffer(1)), RangeError);
  volume.insert(1, slice);
  volume.insert(1, slice);
  assert.equal(render(0), 0);
  section.origin[2] = 1;
  assert.equal(render(0, 1, true), 0);
  section.origin[2] = 1.5;
  assert.equal(render(0, 1, true), applyWindow(200, 0, 42));
  section.origin[2] = 0.5;
  volume.insert(0, slice);
  assert.equal(volume.getPixelAt(0, 0, 0), 42);
  assert.equal(render(42, 512), applyWindow(200, 42, 42));
  assert.equal(volume.getPixelAt(0, 0, 0), 42);
  assert.equal(render(142), 0);
  assert.equal(render(-58), 255);
});
