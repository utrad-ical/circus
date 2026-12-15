import { maskFor } from '../../annotation/VoxelCloud.ts';
import MprImageSource from '../../image-source/MprImageSource.ts';
import { detectOrthogonalSection } from '../../section-util.ts';
import type ViewerEvent from '../../viewer/ViewerEvent.ts';
import { floodFillOnSlice } from '../../volume-util.ts';
import { convertViewerPointToVolumeIndex } from '../tool-util.ts';
import VoxelCloudToolBase, { isVoxelInBounds } from './VoxelCloudToolBase.ts';

/**
 * Bucket tool performs the flood-fill operation along an orthogonal MPR plane.
 */
export default class BucketTool extends VoxelCloudToolBase {
  protected erase = false;
  public dragStartHandler(ev: ViewerEvent): void {
    super.dragStartHandler(ev);
    const viewer = ev.viewer;
    const viewState = viewer.getState();
    if (!viewState) throw new Error('View state not initialized');
    if (viewState.type !== 'mpr') throw new Error('Unsupported view state');
    const section = viewState.section;
    const comp = viewer.getComposition();
    if (!comp) throw new Error('Composition not initialized'); // should not happen

    if (!section) return;

    if (!this.activeCloud) return; // no cloud to paint on

    // determine the orientation of section.
    const orientation = detectOrthogonalSection(section);
    if (orientation === 'oblique') {
      alert('You cannot use bucket tool on oblique MPR image.');
      return;
    }

    const src = comp.imageSource;
    if (!(src instanceof MprImageSource)) {
      throw new Error('Unsupported image source');
    }
    const volumeIndex = convertViewerPointToVolumeIndex(
      viewer,
      ev.viewerX!,
      ev.viewerY!
    );
    if (!isVoxelInBounds(volumeIndex, src.metadata!.voxelCount)) {
      alert('Click within the image.');
      return;
    }

    const mask = maskFor(this.activeCloud);
    floodFillOnSlice(
      {
        getDimension: () => src.metadata!.voxelCount,
        getPixelAt: (x, y, z) => mask.getPixelAt(x, y, z),
        writePixelAt: (value, x, y, z) => mask.writePixelAt(value, x, y, z)
      },
      volumeIndex,
      orientation,
      this.erase
    );
    comp.annotationUpdated();
  }
}
