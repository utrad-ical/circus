import { Vector2, Vector3 } from 'three';
import MprImageSource from '../../image-source/MprImageSource.ts';
import TwoDimensionalImageSource from '../../image-source/TwoDimensionalImageSource.ts';
import {
  orientationAwareTranslation,
  sectionOverlapsVolume
} from '../../section-util.ts';
import {
  clampIndex,
  showSlice,
  sliceAxis,
  sliceIndex
} from '../../slice-navigation.ts';
import type Viewer from '../../viewer/Viewer.ts';
import type ViewState from '../../ViewState.ts';

export default function handlePageBy(viewer: Viewer, step: number): void {
  const state = viewer.getLatestState();
  if (state && step !== 0) pageFrom(viewer, state, step);
}

// A thumb drag measures the entire displacement from its starting state.
export function pageFrom(viewer: Viewer, base: ViewState, step: number): void {
  const src = viewer.getComposition()?.imageSource;
  if (
    !(src instanceof MprImageSource || src instanceof TwoDimensionalImageSource)
  )
    return;
  const metadata = src.metadata;
  if (!metadata) return;
  const { voxelCount, voxelSize } = metadata;

  if (base.type === '2d') {
    const imageNumber = clampIndex(
      Math.round(base.imageNumber + step),
      voxelCount[2]
    );
    const latest = viewer.getLatestState();
    if (latest?.type === '2d' && latest.imageNumber === imageNumber) return;
    viewer.setState({ ...base, imageNumber });
    return;
  }
  if (base.type !== 'mpr') return;
  const axis = sliceAxis(base.section);
  if (axis !== undefined) {
    const count = voxelCount[axis];
    const current = sliceIndex(
      base.section.origin[axis],
      voxelSize[axis],
      count
    );
    const index = clampIndex(Math.round(current + step), count);
    showSlice(viewer, base, metadata, axis, index);
    return;
  }

  const section = orientationAwareTranslation(base.section, voxelSize, step);
  if (
    sectionOverlapsVolume(
      section,
      new Vector2().fromArray(viewer.getResolution()),
      new Vector3().fromArray(voxelSize),
      new Vector3().fromArray(voxelCount)
    )
  )
    viewer.setState({ ...base, section });
}
