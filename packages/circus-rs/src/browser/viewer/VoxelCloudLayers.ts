import type { Vector3D } from '../../common/geometry/index.ts';
import type { MprViewState } from '../ViewState.ts';
import VoxelCloud, {
  drawVoxelCloud,
  maskFor
} from '../annotation/VoxelCloud.ts';

class Layer {
  private canvas?: HTMLCanvasElement;
  private key?: unknown[];

  draw(
    target: CanvasRenderingContext2D,
    state: MprViewState,
    spacing: Vector3D,
    clouds: VoxelCloud[]
  ) {
    if (!clouds.length) {
      this.canvas = undefined;
      this.key = undefined;
      return;
    }
    const { width, height } = target.canvas;
    const { origin, xAxis, yAxis } = state.section;
    // Snapshot numeric values too: callers can mutate the section or spacing in place.
    const key: unknown[] = [
      width,
      height,
      ...origin,
      ...xAxis,
      ...yAxis,
      ...spacing
    ];
    for (const cloud of clouds)
      key.push(maskFor(cloud).version, cloud.color, cloud.alpha);
    const canvas = (this.canvas ??= document.createElement('canvas'));
    const previous = this.key;
    if (
      !previous ||
      previous.length !== key.length ||
      key.some((v, i) => v !== previous[i])
    ) {
      this.key = undefined;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      } else canvas.getContext('2d')!.clearRect(0, 0, width, height);
      for (const cloud of clouds) drawVoxelCloud(cloud, canvas, state, spacing);
      this.key = key;
    }
    target.drawImage(canvas, 0, 0);
  }
}

/** One most recent section per viewer. Editing a mask leaves the other layer intact. */
export default class VoxelCloudLayers {
  private background = new Layer();
  private foreground = new Layer();

  draw(
    canvas: HTMLCanvasElement,
    state: MprViewState,
    spacing: Vector3D,
    clouds: VoxelCloud[]
  ) {
    if (!canvas.width || !canvas.height) return;
    const ctx = canvas.getContext('2d')!;
    this.background.draw(
      ctx,
      state,
      spacing,
      clouds.filter(c => !c.active)
    );
    this.foreground.draw(
      ctx,
      state,
      spacing,
      clouds.filter(c => c.active)
    );
  }
}
