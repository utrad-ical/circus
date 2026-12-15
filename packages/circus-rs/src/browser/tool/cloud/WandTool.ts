import { maskFor } from '../../annotation/VoxelCloud.ts';
import RawVolumeMprImageSource from '../../image-source/RawVolumeMprImageSource.ts';
import MprImageSource from '../../image-source/MprImageSource.ts';
import { isMprImageSourceWithDicomVolume } from '../../image-source/MprImageSourceWithDicomVolume.ts';
import { detectOrthogonalSection } from '../../section-util.ts';
import fuzzySelect from '../../util/fuzzySelect.ts';
import type ViewerEvent from '../../viewer/ViewerEvent.ts';
import type { ToolOptions } from '../Tool.ts';
import { convertViewerPointToVolumeIndex } from '../tool-util.ts';
import VoxelCloudToolBase, { isVoxelInBounds } from './VoxelCloudToolBase.ts';

export type WandToolMode = '2d' | '3d';
export type ReferenceValueOption = 'clickPoint' | number;

export interface WandToolOptions extends ToolOptions {
  mode: WandToolMode;
  threshold: number;
  maxDistance: number;
  baseValue: ReferenceValueOption;
}

export default class WandTool extends VoxelCloudToolBase<WandToolOptions> {
  protected fillValue = 1;
  protected options: WandToolOptions = {
    mode: '3d',
    threshold: 450,
    maxDistance: 500,
    baseValue: 'clickPoint'
  };

  public dragStartHandler(ev: ViewerEvent): void {
    super.dragStartHandler(ev);
    ev.stopPropagation();
    if (!this.activeCloud) return; // no cloud to paint on

    const viewer = ev.viewer;
    const comp = viewer.getComposition();
    if (!comp) throw new Error('Composition not initialized'); // should not happen

    const src = comp.imageSource;
    if (!(src instanceof MprImageSource)) {
      throw new Error('Unsupported image source');
    }

    const viewState = viewer.getState();
    if (!viewState) throw new Error('View state not initialized');
    if (viewState.type !== 'mpr') throw new Error('Unsupported view state');

    const section = viewState.section;

    const startPoint = convertViewerPointToVolumeIndex(
      viewer,
      this.pX!,
      this.pY!
    );

    if (!isVoxelInBounds(startPoint, src.metadata!.voxelCount)) return;
    const { mode, threshold, maxDistance, baseValue } = this.options;

    const target = mode === '2d' ? detectOrthogonalSection(section) : '3d';

    if (target === 'oblique') {
      throw new Error('You cannot use Wand tool 2D on oblique MPR image.');
    }

    const cloud = this.activeCloud;
    const mask = maskFor(cloud);
    if (src instanceof RawVolumeMprImageSource) {
      // Commit the returned selection as one undoable change, even if the
      // pointer was released before the result arrived.
      const { x, y, z } = startPoint;
      void src
        .select({ target, start: [x, y, z], baseValue, threshold, maxDistance })
        .then(lines => {
          if (
            viewer.getComposition() !== comp ||
            maskFor(cloud) !== mask ||
            !comp.annotations.includes(cloud)
          )
            return;
          for (let i = 0; i < lines.length; i += 4) {
            mask.writeSpan(
              this.fillValue,
              lines[i],
              lines[i + 1],
              lines[i + 2],
              lines[i + 3]
            );
          }
          mask.finish();
          comp.dispatchAnnotationChange(cloud);
          comp.annotationUpdated();
        })
        .catch(err => {
          if (viewer.getComposition() === comp) alert(err.message);
        });
      return;
    }

    if (!isMprImageSourceWithDicomVolume(src))
      throw new Error('Unsupported image source');
    const rawData = src.getLoadedDicomVolume();
    if (!rawData) throw new Error('The volume is not loaded.');
    const actualBaseValue =
      typeof baseValue === 'number'
        ? baseValue
        : rawData.getPixelAt(startPoint.x, startPoint.y, startPoint.z);

    fuzzySelect(
      target,
      rawData,
      startPoint,
      actualBaseValue,
      threshold,
      maxDistance,
      (start, end) => {
        mask.writeSpan(this.fillValue, start.x, end.x, start.y, start.z);
      }
    );

    comp.annotationUpdated(viewer);
  }

  public override dragEndHandler(ev: ViewerEvent) {
    if (
      ev.viewer.getComposition()?.imageSource instanceof RawVolumeMprImageSource
    ) {
      ev.stopPropagation();
      return;
    }
    super.dragEndHandler(ev);
  }
}
