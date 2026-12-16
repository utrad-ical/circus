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
import type ViewState from '../ViewState.ts';
import getShadowCanvas from './helper/getShadowCanvas.ts';
import VoxelMaskData from './VoxelMaskData.ts';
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
    drawVoxelCloud(this, viewer.canvas, viewState, source.metadata.voxelSize);
  }
}

export function drawVoxelCloud(
  cloud: VoxelCloud,
  canvas: HTMLCanvasElement,
  viewState: ViewState,
  spacing: Vector3D
): void {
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
  const color = [
    parseInt(cloud.color.substr(1, 2), 16),
    parseInt(cloud.color.substr(3, 2), 16),
    parseInt(cloud.color.substr(5, 2), 16),
    Math.round(0xff * cloud.alpha)
  ];

  // raw section pattern ...
  const sectionImage = new Uint8Array(outRectSize.x * outRectSize.y);
  mask.scanSection(
    indexCloudSection,
    outRectSize.x,
    outRectSize.y,
    sectionImage
  );

  const imageData = context.createImageData(outRectSize.x, outRectSize.y);
  let srcidx = 0,
    pixel,
    dstidx;
  for (let y = 0; y < outRectSize.y; y++) {
    for (let x = 0; x < outRectSize.x; x++) {
      pixel = sectionImage[srcidx];
      dstidx = srcidx << 2; // meaning multiply 4
      if (pixel === 1) {
        imageData.data[dstidx] = color[0];
        imageData.data[dstidx + 1] = color[1];
        imageData.data[dstidx + 2] = color[2];
        imageData.data[dstidx + 3] = color[3];
      }
      srcidx++;
    }
  }

  // Put the image to the shadow canvas
  const shadow = getShadowCanvas(outRectSize);
  const shadowContext = shadow.getContext('2d');
  if (!shadowContext) throw new Error('Failed to get canvas context');
  shadowContext.clearRect(0, 0, resolution.x, resolution.y);
  shadowContext.putImageData(imageData, 0, 0);

  // Transfers the image from the shadow canvas to the actual canvas
  context.drawImage(
    shadow,
    0,
    0,
    outRectSize.x,
    outRectSize.y, // src
    outRect.min.x,
    outRect.min.y,
    outRectSize.x,
    outRectSize.y // dest
  );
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
