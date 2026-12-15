import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3D } from '../../../common/geometry/index.ts';
import RawData from '../../../common/RawData.ts';
import VoxelCloud from '../../annotation/VoxelCloud.ts';
import MprImageSource from '../../image-source/MprImageSource.ts';
import { createOrthogonalMprSection } from '../../section-util.ts';
import type ViewerEvent from '../../viewer/ViewerEvent.ts';
import BrushTool from './BrushTool.ts';
import BucketEraserTool from './BucketEraserTool.ts';
import BucketTool from './BucketTool.ts';
import EraserTool from './EraserTool.ts';

const size: Vector3D = [8, 6, 4];

function click(cloud: VoxelCloud, x: number, y: number): ViewerEvent {
  const imageSource = Object.create(MprImageSource.prototype);
  imageSource.metadata = { voxelCount: size, voxelSize: [1, 1, 1] };
  const composition = {
    imageSource,
    annotations: [cloud],
    annotationUpdated() {}
  };
  const section = createOrthogonalMprSection([8, 6], size, 'axial', 2.5);
  return {
    viewer: {
      getResolution: () => [8, 6],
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
