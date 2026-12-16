import type { Section } from '../common/geometry/index.ts';
import { sectionEquals } from '../common/geometry/index.ts';
import type { DicomVolumeMetadata } from './image-source/volume-loader/DicomVolumeLoader.ts';
import { detectOrthogonalSection } from './section-util.ts';
import type Viewer from './viewer/Viewer.ts';
import type { MprViewState } from './ViewState.ts';

type Axis = 0 | 1 | 2;

export function sliceAxis(section: Section): Axis | undefined {
  switch (detectOrthogonalSection(section)) {
    case 'sagittal':
      return 0;
    case 'coronal':
      return 1;
    case 'axial':
      return 2;
  }
}

export function clampIndex(index: number, count: number) {
  return Math.min(count - 1, Math.max(0, index));
}

export function sliceIndex(position: number, spacing: number, count: number) {
  return clampIndex(Math.floor(position / spacing), count);
}

export function sliceCenter(index: number, spacing: number) {
  return (index + 0.5) * spacing;
}

export function showSlice(
  viewer: Viewer,
  base: MprViewState,
  metadata: DicomVolumeMetadata,
  axis: Axis,
  index: number
) {
  const origin = [...base.section.origin];
  origin[axis] = sliceCenter(index, metadata.voxelSize[axis]);
  const section = { ...base.section, origin };
  // Multiple drag events can request the same slice while it is rendering.
  const latest = viewer.getLatestState();
  if (latest?.type === 'mpr' && sectionEquals(latest.section, section)) return;
  viewer.setState({ ...base, section });
}
