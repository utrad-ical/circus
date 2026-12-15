import { Vector3, Box3 } from 'three';
import type AnisotropicRawData from '../../common/AnisotropicRawData.ts';
import floodFill3d from './floodFill3d.ts';

type VolumeReader = Pick<
  AnisotropicRawData,
  'getDimension' | 'getVoxelSize' | 'getPixelAt'
>;
export type FuzzySelectTarget = '3d' | 'axial' | 'sagittal' | 'coronal';
export default function fuzzySelect(
  target: FuzzySelectTarget,
  rawData: VolumeReader,
  startPoint: Vector3,
  baseValue: number,
  threshold: number,
  maxDistance: number,
  fillLine: (start: Vector3, end: Vector3) => void
) {
  const offsetBox = detectOffsetBox(rawData, startPoint, maxDistance, target);
  if (!offsetBox.containsPoint(startPoint)) return;

  const maxValue = baseValue + threshold;
  const minValue = baseValue - threshold;

  const binarizer = (p: Vector3) => {
    const value = rawData.getPixelAt(p.x, p.y, p.z);
    return minValue <= value && value <= maxValue;
  };

  floodFill3d(startPoint, offsetBox, binarizer, fillLine);
}

/**
 * get boundary box as OFFSET BASED one.
 * including the voxel that is on "max" of the box.
 */
function detectOffsetBox(
  rawData: VolumeReader,
  startPoint: Vector3,
  maxDistance: number,
  target: FuzzySelectTarget
) {
  const voxelSize = new Vector3(...rawData.getVoxelSize());

  const mprBoudaryOffsetBox = new Box3(
    new Vector3(0, 0, 0),
    new Vector3().fromArray(rawData.getDimension()).subScalar(1)
  );
  const maxDistancesInIndex = new Vector3()
    .addScalar(maxDistance)
    .divide(voxelSize)
    .round();

  switch (target) {
    case 'axial':
      maxDistancesInIndex.z = 0;
      break;
    case 'sagittal':
      maxDistancesInIndex.x = 0;
      break;
    case 'coronal':
      maxDistancesInIndex.y = 0;
      break;
  }

  const maxDistanceOffsetBox = new Box3(
    new Vector3(
      startPoint.x - maxDistancesInIndex.x,
      startPoint.y - maxDistancesInIndex.y,
      startPoint.z - maxDistancesInIndex.z
    ),
    new Vector3(
      startPoint.x + maxDistancesInIndex.x,
      startPoint.y + maxDistancesInIndex.y,
      startPoint.z + maxDistancesInIndex.z
    )
  );

  return maxDistanceOffsetBox.intersect(mprBoudaryOffsetBox);
}
