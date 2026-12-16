import { Box2, Vector2, Vector3 } from 'three';
import type { Vector2D } from '../../../common/geometry/index.ts';
import {
  dotFromPointToSection,
  normalVector
} from '../../../common/geometry/index.ts';
import type MprImageSource from '../../image-source/MprImageSource.ts';
import type TwoDimensionalImageSource from '../../image-source/TwoDimensionalImageSource.ts';
import { sliceAxis, sliceIndex } from '../../slice-navigation.ts';
import type Viewer from '../../viewer/Viewer.ts';
import type ViewState from '../../ViewState.ts';

export type Position = 'right' | 'left' | 'top' | 'bottom';
export type Visibility = 'always' | 'hover';
type xywh = [number, number, number, number];
export interface Settings {
  color: string;
  lineWidth: number;
  size: number;
  position: Position;
  marginHorizontal: number;
  marginVertical: number;
  visibility: Visibility;
  visibilityThreshold: number;
  drawVisibilityThreshold: boolean;
}

export interface ScrollbarContainer extends ScrollbarBase {
  viewState: ViewState;
  thumbStep: number;
  thumbPosition: number;
}

interface ScrollbarBase {
  resolution: Vector2D;
  scrollbarTranslate: Vector2D;
  scrollbarLength: number;
  scrollableLength: number;
  scrollbarSteps: number;
  thumbLength: number;
  thumbScale: number;
}

export const createScrollbar = (
  viewer: Viewer,
  viewState: ViewState,
  settings: Settings
): ScrollbarContainer => {
  const composition = viewer.getComposition();
  if (!composition) throw new Error('Composition not initialized'); // should not happen
  const resolution = new Vector2().fromArray(viewer.getResolution());

  const { size, position, marginHorizontal, marginVertical } = settings;

  const scrollbarLength = (() => {
    switch (position) {
      case 'top':
      case 'bottom':
        return resolution.x - marginHorizontal * 2;
      case 'left':
      case 'right':
        return resolution.y - marginVertical * 2;
    }
  })();

  const scrollbarTranslate = ((): Vector2D => {
    switch (position) {
      case 'top':
        return [0 + marginHorizontal, 0 + marginVertical];
      case 'bottom':
        return [0 + marginHorizontal, resolution.y - marginVertical - size];
      case 'left':
        return [0 + marginHorizontal, 0 + marginVertical];
      case 'right':
        return [resolution.x - marginHorizontal - size, 0 + marginVertical];
    }
  })();

  const scrollableLength = Math.max(0, scrollbarLength - size * 2);
  const { current, max } = scrollRange(
    composition.imageSource as MprImageSource | TwoDimensionalImageSource,
    viewState
  );
  const scrollbarSteps = max + 1;
  const thumbLength = Math.min(
    scrollableLength,
    Math.max(size, scrollableLength / scrollbarSteps)
  );
  const thumbScale = max > 0 ? (scrollableLength - thumbLength) / max : 0;

  const scrollbarBase: ScrollbarBase = {
    resolution: [resolution.x, resolution.y],
    scrollbarLength,
    scrollbarTranslate,
    scrollableLength,
    scrollbarSteps,
    thumbLength,
    thumbScale
  };

  // The plane can start outside the track after a free rotation. Clamp
  // the handle, but measure the first drag from the actual plane.
  const thumbPosition = Math.min(max, Math.max(0, current)) * thumbScale;

  return { ...scrollbarBase, viewState, thumbStep: current, thumbPosition };
};

export const determineThumbStepFromPosition = (
  scrollbarBase: ScrollbarBase,
  position: number
): number => {
  const { thumbScale, scrollbarSteps } = scrollbarBase;
  if (!thumbScale) return 0;
  return Math.min(Math.max(0, position / thumbScale), scrollbarSteps - 1);
};

function scrollRange(
  src: MprImageSource | TwoDimensionalImageSource,
  state: ViewState
) {
  if (!src.metadata) return { current: 0, max: 0 };
  const { voxelCount, voxelSize } = src.metadata;
  if (state.type === '2d')
    return { current: state.imageNumber, max: voxelCount[2] - 1 };

  const { section } = state;
  const axis = sliceAxis(section);
  if (axis !== undefined) {
    const count = voxelCount[axis];
    return {
      current: sliceIndex(section.origin[axis], voxelSize[axis], count),
      max: count - 1
    };
  }

  // Project the outermost voxel centers onto the normal. At the exact
  // corners of the box the plane would only touch the volume.
  const spacing = new Vector3().fromArray(voxelSize);
  const size = new Vector3().fromArray(voxelCount).multiply(spacing);
  const span = size.clone().sub(spacing);
  const n = normalVector(section);
  const max =
    Math.abs(n.x) * span.x + Math.abs(n.y) * span.y + Math.abs(n.z) * span.z;
  const current =
    max / 2 - dotFromPointToSection(section, size.multiplyScalar(0.5));
  return { current, max };
}

export type HandleType = 'arrowInc' | 'arrowDec' | 'thumbDrag';

export const drawScrollbar = (
  viewer: Viewer,
  settings: Settings,
  scrollbar: ScrollbarContainer
): { determineHandleType: (p: Vector2) => HandleType | undefined } => {
  const { lineWidth, color, size, position } = settings;
  const { scrollbarTranslate, scrollbarLength, thumbPosition, thumbLength } =
    scrollbar;

  const canvas = viewer.canvas;

  const ctx = canvas.getContext('2d')!;

  const drawArrowTriangle = (isInc: boolean) => {
    const center = size * 0.5;
    const marginX = size * 0.15;
    const marginY = size * 0.2;
    const angle = (isInc ? -1 : 1) * (Math.PI / 180) * 90;
    ctx.save();
    try {
      if (!isInc) ctx.translate(scrollbarLength - size, 0);
      ctx.translate(center, center);
      ctx.rotate(angle);
      ctx.translate(-center, -center);
      ctx.beginPath();
      ctx.moveTo(0 + size * 0.5, 0 + marginY);
      ctx.lineTo(size - marginX, size - marginY);
      ctx.lineTo(0 + marginX, size - marginY);
      ctx.closePath();
      ctx.fill();
    } finally {
      ctx.restore();
    }
  };

  const xywhThumb: xywh = [thumbPosition + size, 0, thumbLength, size];
  const xywhFrame: xywh = [0, 0, scrollbarLength, size];
  const xywhArrowInc: xywh = [0, 0, size, size];
  const xywhArrowDec: xywh = [scrollbarLength - size, 0, size, size];

  ctx.save();
  try {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.translate(...scrollbarTranslate);
    if (position === 'right' || position === 'left') {
      ctx.translate(size, 0);
      ctx.rotate((Math.PI / 180) * 90);
    }
    drawArrowTriangle(true);
    drawArrowTriangle(false);
    ctx.beginPath();
    ctx.rect(...xywhFrame);
    ctx.rect(...xywhArrowInc);
    ctx.rect(...xywhArrowDec);
    ctx.fillRect(...xywhThumb);
    ctx.closePath();
    ctx.stroke();

    const matrix = ctx.getTransform();
    const thumbBoxHitTest = (p: Vector2) => {
      return containsPoint(p, matrix, xywhThumb);
    };

    const arrowIncBoxHitTest = (p: Vector2) => {
      return containsPoint(p, matrix, xywhArrowInc);
    };

    const arrowDecBoxHitTest = (p: Vector2) => {
      return containsPoint(p, matrix, xywhArrowDec);
    };

    const determineHandleType = (p: Vector2): HandleType | undefined => {
      if (thumbBoxHitTest(p)) return 'thumbDrag';
      if (arrowIncBoxHitTest(p)) return 'arrowInc';
      if (arrowDecBoxHitTest(p)) return 'arrowDec';
      return undefined;
    };
    return { determineHandleType };
  } finally {
    ctx.restore();
  }
};

export const drawVisibilityThreshold = (
  viewer: Viewer,
  settings: Settings,
  scrollbar: ScrollbarContainer
): {
  visibilityThresholdBoxHitTest: (p: Vector2) => boolean;
} => {
  const {
    drawVisibilityThreshold,
    lineWidth,
    color,
    size,
    position,
    visibilityThreshold
  } = settings;
  const { scrollbarTranslate, scrollbarLength } = scrollbar;

  const xywhVisibilityThresholdBox = ((): xywh => {
    if (position === 'top' || position === 'right') {
      return [0, 0, scrollbarLength, size + visibilityThreshold];
    } else {
      return [0, size, scrollbarLength, -(size + visibilityThreshold)];
    }
  })();

  const canvas = viewer.canvas;
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  try {
    ctx.translate(...scrollbarTranslate);
    if (position === 'right' || position === 'left') {
      ctx.translate(size, 0);
      ctx.rotate((Math.PI / 180) * 90);
    }
    if (drawVisibilityThreshold) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = color;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.rect(...xywhVisibilityThresholdBox);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const matrix = ctx.getTransform();
    const visibilityThresholdBoxHitTest = (p: Vector2) => {
      return containsPoint(p, matrix, xywhVisibilityThresholdBox);
    };
    return { visibilityThresholdBoxHitTest };
  } finally {
    ctx.restore();
  }
};

const calcTransformedPoint = (matrix: DOMMatrix) => {
  return (p: { x: number; y: number }) => {
    const x = matrix.a * p.x + matrix.c * p.y + matrix.e;
    const y = matrix.b * p.x + matrix.d * p.y + matrix.f;
    return new Vector2(x, y);
  };
};

const containsPoint = (
  point: Vector2,
  matrix: DOMMatrix,
  [x, y, w, h]: xywh
): boolean => {
  const transformedPoint = calcTransformedPoint(matrix);
  const p1 = transformedPoint({ x, y });
  const p2 = transformedPoint({ x: x + w, y: y + h });
  const box = new Box2().expandByPoint(p1).expandByPoint(p2);
  return box.containsPoint(point);
};
