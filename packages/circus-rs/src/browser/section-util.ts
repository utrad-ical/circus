import { Box3, Vector2, Vector3 } from 'three';
import type { Section, Vector2D, Vector3D } from '../common/geometry/index.ts';
import {
  fitRectangle,
  intersectionOfBoxAndPlane,
  normalVector,
  projectPointOntoSection,
  translateSection,
  vectorizeSection
} from '../common/geometry/index.ts';
import {
  intersectsPolygon,
  sortVerticesOfSimplePolygon
} from '../common/geometry/Polygon.ts';
import type { TwoDimensionalViewState } from './ViewState.ts';

export type OrientationString = 'axial' | 'sagittal' | 'coronal' | 'oblique';

/**
 * Converts 3D point in volume coordinate space to 2D point in screen space
 * using the given section.
 * @param section
 * @param resolution
 * @param volumePoint
 * @returns {Vector2}
 */
export function convertVolumeCoordinateToScreenCoordinate(
  section: Section,
  resolution: Vector2,
  volumePoint: Vector3
): Vector2 {
  const vSection = vectorizeSection(section);
  const projection = projectPointOntoSection(section, volumePoint);
  return new Vector2(
    (projection.x * resolution.x) / vSection.xAxis.length(),
    (projection.y * resolution.y) / vSection.yAxis.length()
  );
}

/**
 * Converts 2D point in screen coordinate to 3D point in volume coordinate space.
 */
export function convertScreenCoordinateToVolumeCoordinate(
  section: Section,
  resolution: Vector2,
  screenPoint: Vector2
): Vector3 {
  const vSection = vectorizeSection(section);
  return vSection.origin
    .add(vSection.xAxis.multiplyScalar(screenPoint.x / resolution.x))
    .add(vSection.yAxis.multiplyScalar(screenPoint.y / resolution.y));
}

/**
 * Investigates the section orientation and detects if the section
 * is (almost) orthogonal to one of the three axes.
 * @return One of 'axial', 'sagittal', 'coronal' or 'oblique'
 */
export function detectOrthogonalSection(section: Section): OrientationString {
  const xAxis = new Vector3().fromArray(section.xAxis);
  const yAxis = new Vector3().fromArray(section.yAxis);
  if (parallelToX(xAxis) && parallelToY(yAxis)) return 'axial';
  if (parallelToY(xAxis) && parallelToZ(yAxis)) return 'sagittal';
  if (parallelToX(xAxis) && parallelToZ(yAxis)) return 'coronal';
  return 'oblique';
}

const THRESHOLD = 0.0001;

export function parallelToX(vec: Vector3): boolean {
  const a = vec.angleTo(new Vector3(1, 0, 0));
  return a < THRESHOLD || a > Math.PI - THRESHOLD;
}

export function parallelToY(vec: Vector3): boolean {
  const a = vec.angleTo(new Vector3(0, 1, 0));
  return a < THRESHOLD || a > Math.PI - THRESHOLD;
}

export function parallelToZ(vec: Vector3): boolean {
  const a = vec.angleTo(new Vector3(0, 0, 1));
  return a < THRESHOLD || a > Math.PI - THRESHOLD;
}

/**
 * Converts the given section from index-coordinate to mm-coordinate.
 * @param indexSection The section to convert.
 * @param voxelSize Millimeter per voxel.
 */
export function convertSectionToMm(
  indexSection: Section,
  voxelSize: Vector3
): Section {
  const vSection = vectorizeSection(indexSection);
  const mmSection: Section = {
    origin: convertPointToMm(vSection.origin, voxelSize).toArray(),
    xAxis: convertPointToMm(vSection.xAxis, voxelSize).toArray(),
    yAxis: convertPointToMm(vSection.yAxis, voxelSize).toArray()
  };
  return mmSection;
}

/**
 * Converts the given section from mm-coordinate to index-coordinate
 * @param mmSection The section to convert.
 * @param voxelSize Millimeter per voxel.
 */
export function convertSectionToIndex(
  mmSection: Section,
  voxelSize: Vector3
): Section {
  const vSection = vectorizeSection(mmSection);
  const indexSection: Section = {
    origin: convertPointToIndex(vSection.origin, voxelSize).toArray(),
    xAxis: convertPointToIndex(vSection.xAxis, voxelSize).toArray(),
    yAxis: convertPointToIndex(vSection.yAxis, voxelSize).toArray()
  };
  return indexSection;
}

export function convertPointToMm(
  indexPoint: Vector3,
  voxelSize: Vector3
): Vector3 {
  return indexPoint.clone().multiply(voxelSize);
}

export function convertPointToIndex(
  mmPoint: Vector3,
  voxelSize: Vector3
): Vector3 {
  return mmPoint.clone().divide(voxelSize);
}

/**
 * Performs a parallel translation orthogonal to the screen (aka paging).
 * The sliding amount is determined according to the current section orientation.
 * When the section seems to be orthogonal to one of the axes, this performs a
 * voxel-by-voxel sliding. Otherwise, the sliding is done by a millimeter resolution.
 */
export function orientationAwareTranslation(
  section: Section,
  voxelSize: Vector3D,
  step: number = 1
): Section {
  const orientation = detectOrthogonalSection(section);
  let delta: Vector3;
  switch (orientation) {
    case 'axial':
      delta = new Vector3(0, 0, voxelSize[2] * step);
      break;
    case 'sagittal':
      delta = new Vector3(voxelSize[0] * step, 0, 0);
      break;
    case 'coronal':
      delta = new Vector3(0, voxelSize[1] * step, 0);
      break;
    default:
      delta = new Vector3()
        .fromArray(section.xAxis)
        .cross(new Vector3().fromArray(section.yAxis))
        .normalize()
        .multiplyScalar(step);
      break;
  }
  section = translateSection(section, delta);
  return section;
}

/**
 * Calculates the scale factor relative to the screen pixel
 * @returns The calculated scale factor, where 1 = pixel by pixel, 2 = 200%, 0.5 = 50%
 */
export function calculateScaleFactor(section: Section, mmDim: Vector3): number {
  return mmDim.x / section.xAxis[0];
}

/**
 * Calculates the "fit-to-the-viewer" initial view state section.
 * @param resolution The target viewer size in screen pixels
 * @param volumeSize The target volume size in millimeters
 * @param orientation The orthogonal section
 * @param position The position in the axis orthogonal to the screen
 * @param flip Inverts sections as if the camera were looking from the back to the front
 */
export function createOrthogonalMprSection(
  resolution: Vector2D,
  volumeSize: Vector3D,
  orientation: OrientationString = 'axial',
  position?: number,
  flip?: boolean
): Section {
  // const aspect = resolution[0] / resolution[1];
  const res = new Vector2().fromArray(resolution);
  const vs = new Vector3().fromArray(volumeSize);
  let section: Section;
  switch (orientation) {
    case 'axial': {
      if (typeof position === 'undefined') position = Math.floor(vs.z / 2);
      const rect = fitRectangle(res, new Vector2(vs.x, vs.y));
      const size = rect.getSize(new Vector2());
      const mmpp = [vs.x / size.x, vs.y / size.y];
      section = {
        origin: [-rect.min.x * mmpp[0], -rect.min.y * mmpp[1], position],
        xAxis: [res.x * mmpp[0], 0, 0],
        yAxis: [0, res.y * mmpp[1], 0]
      };
      break;
    }
    case 'sagittal': {
      if (typeof position === 'undefined') position = Math.floor(vs.x / 2);
      const rect = fitRectangle(res, new Vector2(vs.y, vs.z));
      const size = rect.getSize(new Vector2());
      const mmpp = [vs.y / size.x, vs.z / size.y];
      section = {
        origin: [position, -rect.min.x * mmpp[0], -rect.min.y * mmpp[1]],
        xAxis: [0, res.x * mmpp[0], 0],
        yAxis: [0, 0, res.y * mmpp[1]]
      };
      break;
    }
    case 'coronal': {
      if (typeof position === 'undefined') position = Math.floor(vs.y / 2);
      const rect = fitRectangle(res, new Vector2(vs.x, vs.z));
      const size = rect.getSize(new Vector2());
      const mmpp = [vs.x / size.x, vs.z / size.y];
      section = {
        origin: [-rect.min.x * mmpp[0], position, -rect.min.y * mmpp[1]],
        xAxis: [res.x * mmpp[0], 0, 0],
        yAxis: [0, 0, res.y * mmpp[1]]
      };
      break;
    }
    default:
      throw new TypeError('Unsupported orientation');
  }

  if (flip) {
    const origin = [
      section.origin[0] + section.xAxis[0],
      section.origin[1],
      section.origin[2]
    ];
    const xAxis = [-section.xAxis[0], section.xAxis[1], section.xAxis[2]];
    section = { ...section, origin, xAxis };
  }

  return section;
}

/**
 * Calculates the "fit-to-the-viewer" state section on resized.
 *
 * @param section
 * @param oldResolution
 * @param newResolution
 * @returns {Section}
 */
export function adjustOnResized(
  section: Section,
  oldResolution: Vector2D,
  newResolution: Vector2D
): Section {
  const oldResolutionVec: Vector2 = new Vector2().fromArray(oldResolution);
  const newResolutionVec: Vector2 = new Vector2().fromArray(newResolution);

  if (
    (oldResolutionVec.x === newResolutionVec.x &&
      oldResolutionVec.y === newResolutionVec.y) ||
    oldResolutionVec.x === 0 ||
    oldResolutionVec.y === 0 ||
    newResolutionVec.x === 0 ||
    newResolutionVec.y === 0
  )
    return section;

  const newOrigin = convertScreenCoordinateToVolumeCoordinate(
    section,
    oldResolutionVec,
    newResolutionVec.clone().sub(oldResolutionVec).multiplyScalar(-0.5)
  );

  const newXAxis = new Vector3()
    .fromArray(section.xAxis)
    .multiplyScalar(newResolutionVec.x / oldResolutionVec.x);

  const newYAxis = new Vector3()
    .fromArray(section.yAxis)
    .multiplyScalar(newResolutionVec.y / oldResolutionVec.y);

  const newSection: Section = {
    origin: newOrigin.toArray(),
    xAxis: newXAxis.toArray(),
    yAxis: newYAxis.toArray()
  };

  return newSection;
}

/**
 * Returns true if the given section overlaps the volume.
 * @param mmSection The section in millimeters
 * @param resolution The viewer size in screen pixels
 * @param volumeSize The volume size in millimeters
 * @param voxelCount The voxel count
 */
export function sectionOverlapsVolume(
  mmSection: Section,
  resolution: Vector2,
  voxelSize: Vector3,
  voxelCount: Vector3
): boolean {
  // Create the volume box (cuboid)
  const mmVolumeBox: Box3 = new Box3(
    convertPointToMm(new Vector3(0, 0, 0), voxelSize),
    convertPointToMm(voxelCount, voxelSize)
  );

  // Calculates the intersection of the volume box (cuboid) and the section treated as a plane that extends infinitely.
  const mmVolumePolygonVertices = polygonVerticesOfBoxAndSection(
    resolution,
    mmSection,
    mmVolumeBox
  );

  // If there is no intersection point, the section is outside the volume.
  if (!mmVolumePolygonVertices) {
    return false;
  }

  // Calculates the vertex of the section treated as a finitely area.
  const mmSectionPolygonVertices = _polygonVerticesOfSection(
    mmSection,
    resolution
  );

  // Calculates the intersection of the volume box (cuboid) and the section treated as a plane that extends finitely.
  const result = intersectsPolygon(
    mmSectionPolygonVertices,
    mmVolumePolygonVertices
  );
  return result;
}

/**
 * Returns true if the given section overlaps the box.
 * @param mmSection The section in millimeters
 * @param resolution The viewer size in screen pixels
 * @param box The box in millimeters
 */
export function sectionOverlapsBox(
  mmSection: Section,
  resolution: Vector2,
  box: Box3
): boolean {
  // Calculates the intersection of cuboid and the section treated as a plane that extends infinitely.
  const mmBoxPolygonVertices = polygonVerticesOfBoxAndSection(
    resolution,
    mmSection,
    box
  );

  // If there is no intersection point, the section is outside the box.
  if (!mmBoxPolygonVertices) {
    return false;
  }

  // Calculates the vertex of the section treated as a finitely area.
  const mmSectionPolygonVertices = _polygonVerticesOfSection(
    mmSection,
    resolution
  );

  // Calculates the intersection of the cuboid and the section treated as a plane that extends finitely.
  const result = intersectsPolygon(
    mmSectionPolygonVertices,
    mmBoxPolygonVertices
  );
  return result;
}

/**
 * Calculates the intersection of the cuboid and the section treated as a plane that extends infinitely.
 * converts them from volume coordinates (3D) to screen coordinates (2D) and returns them.
 * @param resolution
 * @param mmSection
 * @param mmBox3
 */
export function polygonVerticesOfBoxAndSection(
  resolution: Vector2,
  mmSection: Section,
  mmBox3: Box3
): Vector2[] | null {
  const intersections = intersectionOfBoxAndPlane(mmBox3, mmSection);
  if (!intersections) return null;

  // Convert intersection coordinates from volume 3D coordinate to screen 2D coordinate.
  const vertices: Vector2[] = intersections.map(p3 =>
    convertVolumeCoordinateToScreenCoordinate(mmSection, resolution, p3)
  );

  const sortedVertices: Vector2[] = sortVerticesOfSimplePolygon(vertices);
  return sortedVertices;
}

/**
 * Returns true if the given section overlaps the polygon.
 * @param resolution The viewer size in screen pixels
 * @param mmSection The section in millimeters
 * @param polygonVertices The volume size in millimeters
 */
export function sectionOverlapsPolygon(
  resolution: Vector2,
  mmSection: Section,
  polygonVertices: Vector2[]
): boolean {
  if (!polygonVertices) return false;

  // Calculates the vertex of the section treated as a finitely area.
  const mmSectionPolygonVertices = _polygonVerticesOfSection(
    mmSection,
    resolution
  );

  // Calculates the intersection of the cuboid and the section treated as a plane that extends finitely.
  const overlaps = intersectsPolygon(mmSectionPolygonVertices, polygonVertices);
  return overlaps;
}

/**
 * Converts vertices of boundary box from volume coordinates (3D) into screen coordinates (2D).
 * @param mmSection The section in millimeters
 * @param resolution The viewer size in screen pixels
 */
function _polygonVerticesOfSection(
  mmSection: Section,
  resolution: Vector2
): Vector2[] {
  // Calculates the vertex of the section treated as a finitely area.
  // (v0)+-----+(v1)
  //     |     |
  //     |     |
  // (v3)+-----+(v2)
  const mmSectionVec = vectorizeSection(mmSection);
  const vertices = [
    mmSectionVec.origin,
    new Vector3().add(mmSectionVec.origin).add(mmSectionVec.xAxis),
    new Vector3()
      .add(mmSectionVec.origin)
      .add(mmSectionVec.xAxis)
      .add(mmSectionVec.yAxis),
    new Vector3().add(mmSectionVec.origin).add(mmSectionVec.yAxis)
  ].map(v3 =>
    convertVolumeCoordinateToScreenCoordinate(mmSection, resolution, v3)
  );

  return vertices;
}

/**
 * Translate the section origin to center.
 * @param mmSection The section in millimeters
 * @param resolution The viewer size in screen pixels
 */
export function translateOriginToCenter(
  mmSection: Section,
  resolution: Vector2
): Section {
  const focus = new Vector3().fromArray(mmSection.origin);
  const max = convertScreenCoordinateToVolumeCoordinate(
    mmSection,
    resolution,
    resolution.clone().multiplyScalar(0.5)
  );
  const diff = new Vector3().subVectors(max, focus);
  const origin = new Vector3().subVectors(focus, diff);
  return {
    origin: origin.toArray(),
    xAxis: mmSection.xAxis,
    yAxis: mmSection.yAxis
  };
}

/**
 * Return the point orthogonal projected to the specified section.
 */
export function getOrthogonalProjectedPoint(section: Section, point: Vector3) {
  const normal = normalVector(section);
  const p = new Vector3().subVectors(
    point,
    new Vector3().fromArray(section.origin)
  );
  const zDist = normal.dot(p);

  return zDist !== 0
    ? point.sub(normal.clone().multiplyScalar(zDist))
    : point.clone();
}

/**
 * Return the section rotated around specified axis.
 */
export function rotateSection(
  section: Section,
  rotAxis: Vector3,
  rotCenter: Vector3,
  angle: number
): Section {
  const radian = (Math.PI / 180.0) * angle;
  const vSection = vectorizeSection(section);
  return {
    origin: vSection.origin
      .sub(rotCenter)
      .applyAxisAngle(rotAxis, radian)
      .add(rotCenter)
      .toArray(),
    xAxis: vSection.xAxis.applyAxisAngle(rotAxis, radian).toArray(),
    yAxis: vSection.yAxis.applyAxisAngle(rotAxis, radian).toArray()
  };
}

export function rotateAroundYAxis(section: Section, angle: number): Section {
  const vSection = vectorizeSection(section);
  const rotCenter = vSection.origin.add(vSection.xAxis.divideScalar(2));
  const rotAxis = vSection.yAxis.normalize();
  return rotateSection(section, rotAxis, rotCenter, angle);
}

export function rotateAroundXAxis(section: Section, angle: number): Section {
  const vSection = vectorizeSection(section);
  const rotCenter = vSection.origin.add(vSection.yAxis.divideScalar(2));
  const rotAxis = vSection.xAxis.normalize();
  return rotateSection(section, rotAxis, rotCenter, angle);
}

/**
 * Calculate the section passing through the three points.
 */
export const getSectionFromPoints = (
  points: Vector3D[],
  targetXAxis: number[],
  targetYAxis: number[]
): Section => {
  const size = 1024;
  const threshold0 = 10 ** -5;
  const average = new Vector3(0, 0, 0);

  for (const point of points) {
    average.add(new Vector3().fromArray(point));
  }
  average.divideScalar(points.length);

  const middle = new Vector3().fromArray(points[1]);
  const a = new Vector3().fromArray(points[0]).sub(middle);
  const b = new Vector3().fromArray(points[2]).sub(middle);
  const n = new Vector3().crossVectors(a, b);
  // Compare triangle height to its longest side before normalizing away roundoff.
  const longestSq = Math.max(
    a.lengthSq(),
    b.lengthSq(),
    a.distanceToSquared(b)
  );
  if (n.length() <= 1e-12 * longestSq) {
    throw new Error('The three points are on the same line.');
  }
  n.normalize();

  const leg = (point: number[]) => {
    const scale =
      new Vector3().fromArray(point).dot(n) -
      new Vector3().fromArray(points[0]).dot(n);
    return new Vector3().fromArray(point).sub(n.clone().multiplyScalar(scale));
  };

  const startingPoint = [0, 0, 0];
  let origin = leg(startingPoint);
  if (new Vector3().subVectors(origin, average).lengthSq() < threshold0) {
    startingPoint[1] = startingPoint[1] + size;
    origin = leg(startingPoint);
  }
  startingPoint[0] = startingPoint[0] + size;
  let xAxis = leg(startingPoint);
  if (new Vector3().subVectors(origin, xAxis).lengthSq() < threshold0) {
    startingPoint[1] = startingPoint[1] + size;
    xAxis = leg(startingPoint);
  }
  xAxis.sub(origin);
  xAxis.setLength(new Vector3().fromArray(targetXAxis).length());

  if (
    new Vector3().subVectors(origin, xAxis).sub(average).lengthSq() <
    new Vector3().addVectors(origin, xAxis).sub(average).lengthSq()
  ) {
    xAxis.negate();
  }
  const yAxis = new Vector3()
    .crossVectors(xAxis, n)
    .setLength(new Vector3().fromArray(targetYAxis).length());
  if (
    new Vector3().subVectors(origin, yAxis).sub(average).lengthSq() <
    new Vector3().addVectors(origin, yAxis).sub(average).lengthSq()
  ) {
    yAxis.negate();
  }
  origin = new Vector3()
    .subVectors(average, xAxis.clone().divideScalar(2))
    .sub(yAxis.clone().divideScalar(2));
  return {
    origin: origin.toArray(),
    xAxis: xAxis.toArray(),
    yAxis: yAxis.toArray()
  };
};

export const sectionFrom2dViewState = (
  viewState: TwoDimensionalViewState
): Section => {
  // NOTE: Rotation is not supported yet.
  const { origin, xAxis, yLength, imageNumber } = viewState;
  const section = {
    origin: [origin[0], origin[1], imageNumber],
    xAxis: [xAxis[0], xAxis[1], 0],
    yAxis: [0, yLength, 0]
  };
  return section;
};

export const sectionTo2dViewState = (
  prevState: TwoDimensionalViewState,
  section: Section
): TwoDimensionalViewState => {
  if (detectOrthogonalSection(section) !== 'axial')
    throw new Error('Invalid section.');

  const state: TwoDimensionalViewState = {
    ...prevState,
    origin: [section.origin[0], section.origin[1]],
    xAxis: [section.xAxis[0], section.xAxis[1]],
    yLength: section.yAxis[1],
    imageNumber: Math.round(section.origin[2])
  };
  return state;
};

export const zMinMaxOfSection = (section: Section) => {
  const sectionVertexZValues = [
    section.origin[2],
    section.origin[2] + section.xAxis[2],
    section.origin[2] + section.xAxis[2] + section.yAxis[2],
    section.origin[2] + section.yAxis[2]
  ];

  return [Math.min(...sectionVertexZValues), Math.max(...sectionVertexZValues)];
};
