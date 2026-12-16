import { Box2, Box3, Vector2, Vector3 } from 'three';
import type { Section, Vector3D } from '../../common/geometry/index.ts';
import {
  box2GrowSubpixel,
  intersectionOfBoxAndPlane
} from '../../common/geometry/index.ts';
import type RawData from '../../common/RawData.ts';
import type MprImageSource from '../image-source/MprImageSource.ts';
import {
  convertScreenCoordinateToVolumeCoordinate,
  convertSectionToIndex,
  convertVolumeCoordinateToScreenCoordinate
} from '../section-util.ts';
import type Viewer from '../viewer/Viewer.ts';
import type { default as ViewState, MprViewState } from '../ViewState.ts';
import getShadowCanvas from './helper/getShadowCanvas.ts';
import VoxelMaskData, { ObliqueScan } from './VoxelMaskData.ts';
import type { DrawHints } from './Annotation.ts';
import type Annotation from './Annotation.ts';

// Shared with the editing tools, private to the RS package.
const masks = new WeakMap<VoxelCloud, VoxelMaskData>();
export function maskFor(cloud: VoxelCloud): VoxelMaskData {
  return masks.get(cloud)!;
}

function checkIndex(x: number, y: number, z: number) {
  if (
    !Number.isSafeInteger(x) ||
    !Number.isSafeInteger(y) ||
    !Number.isSafeInteger(z)
  )
    throw new RangeError('Expected integer voxel coordinates.');
}

/**
 * VoxelCloud is a type of Annotation that can be registered to a Composition.
 * This represents one voxel cloud annotation (aka voxel label).
 * An instance of VoxelCloud can be updated manually by the consumer
 * of CIRCUS RS, or automatically by various cloud manipulation tools.
 */
export default class VoxelCloud implements Annotation {
  /**
   * Displayed color of the cloud, in the form of '#ff00ff'
   */
  public color?: string;

  /**
   * Alpha value of the cloud, must be between 0.0 and 1.0
   */
  public alpha?: number;

  constructor() {
    masks.set(this, new VoxelMaskData());
  }

  /** Read and write in source voxel coordinates, including for cropped labels. */
  getVoxel(x: number, y: number, z: number): boolean {
    checkIndex(x, y, z);
    return !!maskFor(this).getPixelAt(x, y, z);
  }

  setVoxel(x: number, y: number, z: number, value: boolean): void {
    checkIndex(x, y, z);
    maskFor(this).writePixelAt(Number(value), x, y, z);
  }

  clear(): void {
    masks.set(this, new VoxelMaskData());
  }

  isEmpty(): boolean {
    return this.getVoxelCount() === 0;
  }

  getBoundingBox() {
    return maskFor(this).getBoundingBox();
  }

  getVoxelCount(): number {
    return maskFor(this).getVoxelCount();
  }

  /** Replace the mask with a binary volume at the given source voxel offset. */
  importVolume(volume: RawData, origin: Vector3D): void {
    masks.set(this, VoxelMaskData.fromRawData(volume, origin));
  }

  /** Return an independent packed binary volume, or null for an empty mask. */
  exportVolume() {
    return maskFor(this).toRawData();
  }

  /** Shares unchanged blocks until either copy is edited. */
  clone(): VoxelCloud {
    const copy = Object.assign(new VoxelCloud(), this);
    masks.set(copy, maskFor(this).clone());
    return copy;
  }

  /**
   * Determines whether this VoxelCloud is the target of the
   * cloud manipulation tools (e.g., BrushTool, EraserTool).
   */
  public active: boolean = true;

  public id?: string;

  /**
   * If set to true, draws some additional marks useful for debugging.
   */
  public debugPoint: boolean = false;

  public draw(viewer: Viewer, viewState: ViewState, hints: DrawHints): void {
    const composition = viewer.getComposition();
    if (!composition) return;
    const source = composition.imageSource as MprImageSource;
    if (!source.metadata) return;
    prepareCloud(
      this,
      viewer.canvas,
      viewState,
      source.metadata.voxelSize
    )?.draw();
  }
}

// All layers draw synchronously. Only the largest scratch allocation is retained.
let pixels = new Uint32Array(0);

// Read the RGBA bytes in the same native byte order used for writing pixels.
const rgba = new Uint8ClampedArray(4);
const packed = new Uint32Array(rgba.buffer);
function packColor(color: string, alpha: number) {
  rgba[0] = parseInt(color.slice(1, 3), 16);
  rgba[1] = parseInt(color.slice(3, 5), 16);
  rgba[2] = parseInt(color.slice(5, 7), 16);
  rgba[3] = Math.round(0xff * alpha);
  return packed[0];
}

export function drawVoxelClouds(
  clouds: VoxelCloud[],
  canvas: HTMLCanvasElement,
  state: MprViewState,
  spacing: Vector3D
) {
  const { width, height } = canvas;
  const visible = [];
  let area = 0;
  for (const cloud of clouds) {
    const prepared = prepareCloud(cloud, canvas, state, spacing);
    if (!prepared) continue;
    visible.push(prepared);
    area += prepared.count;
  }
  // Building a full-screen lookup only pays for itself with substantial overlap.
  const shared =
    area >= 5 * width * height
      ? new ObliqueScan(
          convertSectionToIndex(
            state.section,
            new Vector3().fromArray(spacing)
          ),
          width,
          height
        )
      : undefined;
  for (const prepared of visible) prepared.draw(shared);
}

function prepareCloud(
  cloud: VoxelCloud,
  canvas: HTMLCanvasElement,
  viewState: ViewState,
  spacing: Vector3D
) {
  if (!viewState || !cloud.color || !cloud.alpha) return;
  const mask = maskFor(cloud);
  const bounds = mask.drawingBounds();
  if (!bounds) return;
  if (viewState.type !== 'mpr') throw new Error('Unsupported view state.');

  const voxelSize = new Vector3().fromArray(spacing);

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Failed to get canvas context');

  const resolution = new Vector2(canvas.width, canvas.height);
  const section = viewState.section;

  /*
   * STEP 1. Check if this cloud intersects the current section.
   */
  const mmOrigin = new Vector3().fromArray(bounds.origin).multiply(voxelSize);
  const mmDim = new Vector3().fromArray(bounds.size).multiply(voxelSize);
  const intersections = intersectionOfBoxAndPlane(
    new Box3(mmOrigin, new Vector3().addVectors(mmOrigin, mmDim)),
    section
  );

  if (!intersections) {
    // The bounding box of this voxel cloud does not intersect
    // with the section.
    // No need to draw anything.
    return;
  }

  /*
   * STEP 2. Determine the bounding box of intersection points.
   */

  // Converts the 3D intersection points to section-based 2D coordinates
  // and get the box that contains all the intersection points.
  const containingBox = new Box2().makeEmpty();
  intersections.forEach(i => {
    const p2 = convertVolumeCoordinateToScreenCoordinate(
      section,
      resolution,
      i
    );
    containingBox.expandByPoint(p2);
    if (cloud.debugPoint) circle(context, p2);
  });

  box2GrowSubpixel(containingBox);
  const screenRect: Box2 = new Box2(new Vector2(0, 0), resolution.clone());

  // The final on-screen rectangle inside the canvas
  const outRect = screenRect.intersect(containingBox);
  const outRectSize = outRect.getSize(new Vector2());
  if (outRect.isEmpty() || outRectSize.x === 0 || outRectSize.y === 0) {
    // The voxel cloud will not appear within the rectangle of the screen
    return;
  }

  if (cloud.debugPoint) rectangle(context, outRect);

  // Calculates the sub-section of the current section which
  // contains the intersection area of this voxel cloud.
  const boundingOrigin = convertScreenCoordinateToVolumeCoordinate(
    section,
    resolution,
    new Vector2(outRect.min.x, outRect.min.y)
  );
  const boundingXAxisEnd = convertScreenCoordinateToVolumeCoordinate(
    section,
    resolution,
    new Vector2(outRect.max.x, outRect.min.y)
  );
  const boundingYAxisEnd = convertScreenCoordinateToVolumeCoordinate(
    section,
    resolution,
    new Vector2(outRect.min.x, outRect.max.y)
  );

  const cloudSection: Section = {
    origin: boundingOrigin.toArray(),
    xAxis: boundingXAxisEnd.clone().sub(boundingOrigin).toArray(),
    yAxis: boundingYAxisEnd.clone().sub(boundingOrigin).toArray()
  };
  const indexCloudSection: Section = convertSectionToIndex(
    cloudSection,
    voxelSize
  );

  /*
   * STEP 3. Create the image data
   */
  const { x: width, y: height } = outRectSize;
  if (!mask.mayIntersect(indexCloudSection, width, height)) return;
  const count = width * height;
  const color = packColor(cloud.color, cloud.alpha);
  return {
    count,
    draw(shared?: ObliqueScan) {
      if (pixels.length < count) pixels = new Uint32Array(count);
      mask.scanSection(
        indexCloudSection,
        width,
        height,
        pixels,
        color,
        shared,
        outRect.min.x,
        outRect.min.y
      );

      // putImageData overwrites every pixel in the rectangle, including transparent ones.
      const bytes = new Uint8ClampedArray(pixels.buffer, 0, count * 4);
      const imageData = new ImageData(bytes, width, height);
      const shadow = getShadowCanvas(outRectSize);
      const shadowContext = shadow.getContext('2d');
      if (!shadowContext) throw new Error('Failed to get canvas context');
      shadowContext.putImageData(imageData, 0, 0);

      // Transfers the image from the shadow canvas to the actual canvas
      context.drawImage(
        shadow,
        0,
        0,
        width,
        height, // src
        outRect.min.x,
        outRect.min.y,
        width,
        height // dest
      );
    }
  };
}
/**
 * For debugging
 */
function circle(
  context: CanvasRenderingContext2D,
  center: Vector2,
  radius: number = 2,
  color: string = 'rgba(255, 0, 0, 1.0)'
): void {
  context.save();
  context.beginPath();
  context.arc(center.x, center.y, radius, 0, Math.PI * 2);
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.restore();
}

function rectangle(
  context: CanvasRenderingContext2D,
  rect: Box2,
  color: string = 'rgba(128, 128, 128, 1.0)',
  linewidth: number = 1
): void {
  context.save();
  context.beginPath();
  const size = rect.getSize(new Vector2());
  context.rect(rect.min.x, rect.min.y, size.x, size.y);
  context.closePath();
  context.lineWidth = linewidth;
  context.strokeStyle = color;
  context.stroke();
  context.restore();
}
