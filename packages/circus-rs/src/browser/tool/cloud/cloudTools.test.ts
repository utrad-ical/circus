import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  Section,
  Vector2D,
  Vector3D
} from '../../../common/geometry/index.ts';
import RawData from '../../../common/RawData.ts';
import VoxelCloud from '../../annotation/VoxelCloud.ts';
import MprImageSource from '../../image-source/MprImageSource.ts';
import { createOrthogonalMprSection } from '../../section-util.ts';
import type ViewerEvent from '../../viewer/ViewerEvent.ts';
import { convertViewerPointToVolumeIndex } from '../tool-util.ts';
import BrushTool from './BrushTool.ts';
import BucketEraserTool from './BucketEraserTool.ts';
import BucketTool from './BucketTool.ts';
import EraserTool from './EraserTool.ts';

const size: Vector3D = [8, 6, 4];

function click(
  cloud: VoxelCloud,
  x: number,
  y: number,
  options: {
    section?: Section;
    resolution?: Vector2D;
    voxelCount?: Vector3D;
    voxelSize?: Vector3D;
  } = {}
): ViewerEvent {
  const {
    section = createOrthogonalMprSection([8, 6], size, 'axial', 2.5),
    resolution = [8, 6],
    voxelCount = size,
    voxelSize = [1, 1, 1]
  } = options;
  const imageSource = Object.create(MprImageSource.prototype);
  imageSource.metadata = { voxelCount, voxelSize };
  const composition = {
    imageSource,
    annotations: [cloud],
    dispatchAnnotationChanging() {},
    annotationUpdated() {}
  };
  return {
    viewer: {
      getResolution: () => resolution,
      getComposition: () => composition,
      getState: () => ({ type: 'mpr', section })
    },
    viewerX: x,
    viewerY: y,
    original: { screenX: 1, screenY: 1 },
    stopPropagation() {}
  } as unknown as ViewerEvent;
}

function compare(cloud: VoxelCloud, expected: RawData) {
  for (let z = 0; z < size[2]; z++)
    for (let y = 0; y < size[1]; y++)
      for (let x = 0; x < size[0]; x++)
        assert.equal(
          cloud.getVoxel(x, y, z),
          !!expected.getPixelAt(x, y, z),
          String([x, y, z])
        );
}

for (const Tool of [BrushTool, EraserTool]) {
  test(`${Tool.name} clips the stroke at the last row and column`, () => {
    const cloud = new VoxelCloud();
    const volume = new RawData(size, 'binary');
    const initial = Tool === EraserTool ? 1 : 0;
    volume.fillAll(initial);
    cloud.importVolume(volume, [0, 0, 0]);
    const tool = new Tool();
    tool.setOptions({ width: 3 });
    tool.dragStartHandler(click(cloud, 7, 5));

    const expected = new RawData(size, 'binary');
    expected.fillAll(initial);
    expected.fillCuboid(1 - initial, { origin: [6, 4, 2], size: [2, 2, 1] });
    compare(cloud, expected);
  });
}

test('an oblique brush covers every pixel under the cursor and erases the same footprint', () => {
  const section = {
    origin: [28.5, 10.5, 46.5],
    xAxis: [80, 0, 60],
    yAxis: [-36, 80, 48]
  };
  for (const width of [1, 3, 9]) {
    const cloud = new VoxelCloud();
    const event = click(cloud, 40.5, 40.5, {
      section,
      resolution: [100, 100],
      voxelCount: [200, 200, 200],
      voxelSize: [0.5, 0.5, 1]
    });
    const brush = new BrushTool();
    brush.setOptions({ width });
    brush.dragStartHandler(event);
    if (width === 1) assert.equal(cloud.getVoxelCount(), 1);
    assert.ok(cloud.getVoxel(92, 85, 90));
    const radius = (width - 1) / 2;
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        const { x, y, z } = convertViewerPointToVolumeIndex(
          event.viewer,
          40.5 + i,
          40.5 + j
        );
        assert.ok(cloud.getVoxel(x, y, z), String([width, i, j]));
      }
    }
    const eraser = new EraserTool();
    eraser.setOptions({ width });
    eraser.dragStartHandler(event);
    assert.ok(cloud.isEmpty());
  }
});

test('a half-scale axial brush fills the voxels between screen samples', () => {
  const cloud = new VoxelCloud();
  const event = click(cloud, 2, 1, { resolution: [4, 3] });
  const brush = new BrushTool();
  brush.setOptions({ width: 3 });
  brush.dragStartHandler(event);
  const expected = new RawData(size, 'binary');
  expected.fillCuboid(1, { origin: [2, 0, 2], size: [5, 5, 1] });
  compare(cloud, expected);
});

test('an oblique drag stays on x = z across voxel corners in either direction', () => {
  const section = { origin: [0, 0, 0], xAxis: [8, 0, 8], yAxis: [0, 6, 0] };
  for (const width of [1, 3]) {
    const expected = new RawData(size, 'binary');
    expected.fillAll((x, y, z) =>
      Number(
        x === z &&
          Math.abs(x - y) < width &&
          Math.min(x, y) >= 1 - (width - 1) / 2 &&
          Math.max(x, y) <= 3 + (width - 1) / 2
      )
    );
    for (const [a, b] of [
      [1, 3],
      [3, 1]
    ]) {
      const cloud = new VoxelCloud();
      const brush = new BrushTool();
      brush.setOptions({ width });
      brush.dragStartHandler(click(cloud, a, a, { section }));
      brush.dragHandler(click(cloud, b, b, { section }));
      compare(cloud, expected);
    }
  }
});

test('a long width-one stroke through grid corners paints only the diagonal', () => {
  const cloud = new VoxelCloud();
  const section = { origin: [0, 0, 0], xAxis: [32, 0, 32], yAxis: [0, 32, 0] };
  const at = (n: number) =>
    click(cloud, n, n, {
      section,
      resolution: [32, 32],
      voxelCount: [32, 32, 32]
    });
  const brush = new BrushTool();
  brush.dragStartHandler(at(0));
  brush.dragHandler(at(22));
  assert.equal(cloud.getVoxelCount(), 23);
  for (let n = 0; n <= 22; n++) assert.ok(cloud.getVoxel(n, n, n));
});

test('Bucket fills the clicked slice when the label has a nonzero origin', () => {
  const cloud = new VoxelCloud();
  const volume = new RawData([3, 3, 1], 'binary');
  volume.writePixelAt(1, 0, 0, 0);
  cloud.importVolume(volume, [2, 1, 2]);
  new BucketTool().dragStartHandler(click(cloud, 3, 2));

  const expected = new RawData(size, 'binary');
  expected.fillCuboid(1, { origin: [0, 0, 2], size: [8, 6, 1] });
  compare(cloud, expected);
});

test('Bucket erases the clicked component of an offset label', () => {
  const cloud = new VoxelCloud();
  const volume = new RawData([3, 3, 1], 'binary');
  volume.fillAll(1);
  cloud.importVolume(volume, [2, 1, 2]);
  new BucketEraserTool().dragStartHandler(click(cloud, 3, 2));
  assert.ok(cloud.isEmpty());
});

test('an editable clone leaves the original mask and its exported data untouched', () => {
  const cloud = new VoxelCloud();
  cloud.setVoxel(31, 32, 33, true);
  cloud.setVoxel(32, 32, 33, true);
  const before = cloud.exportVolume()!;
  const edit = cloud.clone();
  edit.setVoxel(31, 32, 33, false);
  edit.setVoxel(511, 511, 2534, true);
  assert.deepEqual(edit.getBoundingBox(), {
    origin: [32, 32, 33],
    size: [480, 480, 2502]
  });
  assert.equal(cloud.getVoxelCount(), 2);
  assert.ok(cloud.getVoxel(31, 32, 33));
  assert.ok(!cloud.getVoxel(511, 511, 2534));
  edit.clear();
  assert.equal(edit.exportVolume(), null);
  assert.deepEqual(cloud.exportVolume()!.volume.data, before.volume.data);
});
