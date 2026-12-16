import assert from 'node:assert/strict';
import { test } from 'node:test';
import RawData from '../../common/RawData.ts';
import type { Section, Vector3D } from '../../common/geometry/index.ts';
import { scanBoundingBox } from '../volume-util.ts';
import VoxelMaskData, { ObliqueScan } from './VoxelMaskData.ts';

test('raw mask round trips across byte, row, and block boundaries', () => {
  for (let width = 1; width <= 70; width++) {
    const origin: Vector3D = [width - 34, 29, -2];
    const volume = new RawData([width, 9, 6], 'binary');
    let count = 0;
    volume.fillAll((x, y, z) => {
      const bit = Number((x * 13 + y * 11 + z * 7 + width) % 17 < 7);
      count += bit;
      return bit;
    });
    const mask = VoxelMaskData.fromRawData(volume, origin);
    assert.equal(mask.getVoxelCount(), count);
    const box = scanBoundingBox(volume)!;
    volume.transformBoundingBox(box);
    const result = mask.toRawData()!;
    assert.deepEqual(
      result.origin,
      origin.map((n, i) => n + box.origin[i])
    );
    assert.deepEqual(result.volume.getDimension(), volume.getDimension());
    assert.deepEqual(result.volume.data, volume.data);
  }
});

test('bounds and packed bytes match the legacy crop for small and offset labels', () => {
  const volume = new RawData([100, 80, 70], 'binary');
  assert.equal(VoxelMaskData.fromRawData(volume, [0, 0, 0]).toRawData(), null);
  for (const p of [
    [31, 32, 33],
    [32, 32, 33],
    [34, 37, 60],
    [97, 71, 65]
  ] as Vector3D[]) {
    volume.writePixelAt(1, ...p);
    const mask = VoxelMaskData.fromRawData(volume, [11, 15, 19]);
    const box = scanBoundingBox(volume)!;
    const expected = new RawData(box.size, 'binary');
    expected.copy(volume, box);
    const result = mask.toRawData()!;
    assert.deepEqual(
      result.origin,
      box.origin.map((v, i) => v + [11, 15, 19][i])
    );
    assert.deepEqual(result.volume.getDimension(), box.size);
    assert.deepEqual(result.volume.data, expected.data);
    assert.equal(mask.getPixelAt(p[0] + 11, p[1] + 15, p[2] + 19), 1);
  }
});

test('snapshots isolate edits to full and partially filled blocks in either direction', () => {
  const mask = new VoxelMaskData();
  for (let z = 0; z < 32; z++)
    for (let y = 0; y < 32; y++) mask.writeSpan(1, -3, 65, y, z);
  const copy = mask.clone();
  assert.equal(mask.getVoxelCount(), 69 * 32 * 32);
  copy.writeSpan(0, -3, 32, 0, 0);
  mask.writePixelAt(0, 65, 0, 0);
  assert.equal(mask.getPixelAt(31, 0, 0), 1);
  assert.equal(copy.getPixelAt(65, 0, 0), 1);
  assert.equal(copy.getVoxelCount(), 69 * 32 * 32 - 36);
  assert.equal(mask.getVoxelCount(), 69 * 32 * 32 - 1);
  const next = copy.clone();
  for (let z = 0; z < 32; z++)
    for (let y = 0; y < 32; y++) next.writeSpan(0, -3, 65, y, z);
  assert.equal(next.getVoxelCount(), 0);
  assert.equal(next.getBoundingBox(), null);
  assert.deepEqual(copy.getBoundingBox(), {
    origin: [-3, 0, 0],
    size: [69, 32, 32]
  });
});

test('one small label crossing all three block boundaries packs as one volume', () => {
  const mask = new VoxelMaskData();
  for (let z = 31; z <= 32; z++)
    for (let y = 31; y <= 32; y++) mask.writeSpan(1, 31, 32, y, z);
  assert.equal(mask.getVoxelCount(), 8);
  assert.deepEqual(mask.getBoundingBox(), {
    origin: [31, 31, 31],
    size: [2, 2, 2]
  });
  const snapshot = mask.clone();
  const packed = mask.toRawData()!;
  assert.deepEqual(packed.origin, [31, 31, 31]);
  assert.deepEqual(packed.volume.getDimension(), [3, 3, 2]);
  assert.deepEqual(
    [...new Uint8Array(packed.volume.data)],
    [0b11011000, 0b01101100, 0]
  );
  mask.writePixelAt(0, 32, 32, 32);
  assert.equal(mask.getVoxelCount(), 7);
  assert.equal(snapshot.getVoxelCount(), 8);
  assert.equal(snapshot.getPixelAt(32, 32, 32), 1);
});

test('a zoomed section skips holes but includes unsummarized brush edits', () => {
  const mask = new VoxelMaskData();
  mask.writePixelAt(1, -10, -10, -10);
  mask.writePixelAt(1, 80, 80, 80);
  mask.finish();
  const view = { origin: [32, 32, 32], xAxis: [20, 0, 10], yAxis: [0, 20, 10] };
  assert.equal(mask.mayIntersect(view, 512, 512), false);
  mask.writePixelAt(1, 33, 33, 50);
  mask.finish();
  assert.equal(mask.mayIntersect(view, 512, 512), false);
  mask.writePixelAt(1, 32, 32, 32);
  assert.equal(mask.mayIntersect(view, 512, 512), true);
  mask.finish();
  assert.equal(mask.mayIntersect(view, 512, 512), true);
});

test('panning and downsampling use the same pixel centers as MPR', () => {
  const mask = new VoxelMaskData();
  mask.writePixelAt(1, 1, 1, 0);
  const pixels = new Uint32Array(4);
  for (const [offset, span] of [
    [0.75, 2],
    [0, 4]
  ]) {
    const section = {
      origin: [offset, offset, 0.5],
      xAxis: [span, 0, 0],
      yAxis: [0, span, 0]
    };
    mask.scanSection(section, 2, 2, pixels, 1);
    assert.deepEqual([...pixels], [1, 0, 0, 0]);
  }
});

test('orthogonal and oblique mask sections sample voxel indices at pixel centers', () => {
  const volume = new RawData([97, 71, 68], 'binary');
  volume.fillAll((x, y, z) =>
    Number((x + 3 * y + 5 * z) % 9 < 3 && (x < 24 || x >= 65))
  );
  const mask = VoxelMaskData.fromRawData(volume, [0, 0, 0]);
  const sections: Section[] = [
    { origin: [-8, 0, 31.5], xAxis: [112, 0, 0], yAxis: [0, 71, 0] },
    { origin: [10.5, 75, 0], xAxis: [0, -80, 0], yAxis: [0, 0, 72] },
    { origin: [100, 32, 0], xAxis: [-104, 0, 0], yAxis: [0, 0, 68] },
    { origin: [-1, 35, -3], xAxis: [101, -34, 17], yAxis: [-5, 44, 65] }
  ];
  const color = 0xc8ab39e4;
  const actual = new Uint32Array(132 * 89).fill(0xffffffff);
  for (const section of sections) {
    const expected = new Uint8Array(132 * 89);
    for (let j = 0; j < 89; j++) {
      for (let i = 0; i < 132; i++) {
        const [x, y, z] = section.origin.map((v, d) =>
          Math.floor(
            v +
              (j + 0.5) * (section.yAxis[d] / 89) +
              (i + 0.5) * (section.xAxis[d] / 132)
          )
        );
        if (x >= 0 && x < 97 && y >= 0 && y < 71 && z >= 0 && z < 68)
          expected[j * 132 + i] = volume.getPixelAt(x, y, z);
      }
    }
    assert.ok(mask.mayIntersect(section, 132, 89) || !expected.includes(1));
    mask.scanSection(section, 132, 89, actual, color);
    assert.deepEqual(
      actual,
      Uint32Array.from(expected, bit => (bit ? color : 0))
    );
  }
});

test('reversed and magnified scans overwrite holes, full blocks and live edits', () => {
  const mask = new VoxelMaskData();
  for (let z = 0; z < 32; z++)
    for (let y = 0; y < 32; y++) mask.writeSpan(1, -32, 31, y, z);
  mask.finish();
  mask.writePixelAt(0, 0, 31, 31);
  mask.writeSpan(1, 64, 95, 31, 31);
  const sections: Section[] = [
    { origin: [96, 32, 31], xAxis: [-160, 0, 0], yAxis: [0, -34, 0] },
    { origin: [-1, 32, 32], xAxis: [0, -34, 0], yAxis: [0, 0, -34] },
    { origin: [-34, 31, 32], xAxis: [132, 0, 0], yAxis: [0, 0, -34] },
    { origin: [0, 31, 32], xAxis: [66, 0, -1e-9], yAxis: [0, 1, 0] },
    { origin: [96, 32, -1], xAxis: [-160, -16, 32], yAxis: [17, -34, 68] },
    { origin: [-1, 0, -1], xAxis: [0, 64, 64], yAxis: [0, 34, -34] }
  ];
  const width = 256,
    height = 68;
  const pixels = new Uint32Array(width * height).fill(17);
  for (const section of sections) {
    const expected = new Uint32Array(width * height);
    for (let j = 0; j < height; j++) {
      const p = section.origin.map(
        (v, d) =>
          v +
          ((j + 0.5) * section.yAxis[d]) / height +
          0.5 * (section.xAxis[d] / width)
      );
      for (let i = 0; i < width; i++) {
        const [x, y, z] = p.map(Math.floor);
        expected[j * width + i] = mask.getPixelAt(x, y, z);
        for (let d = 0; d < 3; d++) p[d] += section.xAxis[d] / width;
      }
    }
    mask.scanSection(section, width, height, pixels, 1);
    assert.deepEqual(pixels, expected);
  }
});

test('shared and individual scans of a crop match the full oblique image', () => {
  const mask = new VoxelMaskData();
  for (let z = -32; z < 32; z++)
    for (let y = 0; y < 32; y++) {
      mask.writeSpan(1, -32, 0, y, z);
      mask.writePixelAt(1, 32 + ((z + y) & 31), y, z);
    }
  mask.finish();
  const screen = {
    origin: [-40.25, 0.31, -32],
    xAxis: [112, 3, 0],
    yAxis: [1, 29, 65]
  };
  const plan = new ObliqueScan(screen, 200, 130);
  const color = 0xf829ae31;
  const full = new Uint32Array(200 * 130);
  mask.scanSection(screen, 200, 130, full, color);
  assert.ok(plan.prepare().includes(0));
  for (const [left, top, width, height] of [
    [0, 0, 200, 130],
    [11, 7, 170, 110],
    [110, 41, 56, 37]
  ]) {
    const crop = { left, top, width, height };
    const expected = new Uint32Array(width * height);
    for (let j = 0; j < height; j++) {
      const pos = (j + top) * 200 + left;
      expected.set(full.subarray(pos, pos + width), j * width);
    }
    const actual = new Uint32Array(width * height).fill(1);
    mask.scanSection(screen, 200, 130, actual, color, undefined, crop);
    assert.deepEqual(actual, expected);
    actual.fill(1);
    mask.scanSection(screen, 200, 130, actual, color, plan, crop);
    assert.deepEqual(actual, expected);
  }
});

test('render versions track edits independently across snapshots', () => {
  const mask = new VoxelMaskData();
  mask.writePixelAt(1, 1, 2, 3);
  const beforeFinish = mask.version;
  mask.finish();
  assert.notEqual(mask.version, beforeFinish);
  const version = mask.version;
  const copy = mask.clone();
  assert.equal(copy.version, version);
  mask.writePixelAt(1, 1, 2, 3);
  mask.writePixelAt(0, 40, 2, 3);
  assert.equal(mask.version, version);
  mask.writePixelAt(0, 1, 2, 3);
  assert.notEqual(mask.version, version);
  assert.equal(copy.version, version);
  copy.writeSpan(1, 30, 36, 2, 3);
  const stroke = copy.version;
  assert.notEqual(stroke, version);
  assert.notEqual(stroke, mask.version);
  copy.writeSpan(1, 35, 37, 2, 3);
  assert.notEqual(copy.version, stroke);
});
