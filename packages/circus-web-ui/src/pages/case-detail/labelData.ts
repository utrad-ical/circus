import type { CaseLabel } from '@utrad-ical/circus-api-schema';
import generateUniqueId from '#utils/generateUniqueId.ts';
import * as rs from '@utrad-ical/circus-rs';
import type { Section, Vector2D, Vector3D } from '@utrad-ical/circus-rs';
import {
  detectOrthogonalSection,
  sectionTo2dViewState
} from '@utrad-ical/circus-rs';
import { focusBy } from '@utrad-ical/circus-rs';
import { gzipSync } from 'fflate';
import { api } from '#utils/api.ts';
import { sha1 } from '#utils/util.ts';

type InternalLabelDataMap = {
  voxel: InternalVoxelLabelData;
  rectangle: PlaneFigureLabelData;
  ellipse: PlaneFigureLabelData;
  cuboid: SolidFigureLabelData;
  ellipsoid: SolidFigureLabelData;
  point: PointLabelData;
  ruler: RulerLabelData;
};

export type LabelType = keyof InternalLabelDataMap;

export interface LabelAppearance {
  /**
   * Hexadeciaml string like '#ff00ff'.
   */
  color: string;
  /**
   * A float from 0 (transparent) to 1.0 (opaque).
   */
  alpha: number;
}

type InternalVoxelLabelData = LabelAppearance & {
  // Only edit a clone. History and duplicates can share this snapshot.
  mask: rs.VoxelCloud;
  saved?: ExternalVoxelLabelData;
};

type ExternalVoxelLabelData = Extract<CaseLabel, { type: 'voxel' }>['data'];

type SolidFigureLabelData = LabelAppearance & SolidFigureAnnotationData;
type SolidFigureAnnotationData = {
  min: Vector3D;
  max: Vector3D;
};

type PlaneFigureLabelData = LabelAppearance & PlaneFigureAnnotationData;
type PlaneFigureAnnotationData = {
  min: Vector2D;
  max: Vector2D;
  z: number;
};

type PointLabelData = LabelAppearance & PointAnnotationData;
type PointAnnotationData = {
  location: Vector3D;
};

type RulerLabelData = LabelAppearance & RulerAnnotationData;
type RulerAnnotationData = {
  section: Section;
  start: Vector3D;
  end: Vector3D;
  labelPosition?: Vector2D;
};

export type InternalLabelDataOf<T extends keyof InternalLabelDataMap> = {
  type: T;
  data: InternalLabelDataMap[T];
};

export type InternalLabelData = {
  [T in keyof InternalLabelDataMap]: InternalLabelDataOf<T>;
}[keyof InternalLabelDataMap];

export type InternalLabelOf<T extends keyof InternalLabelDataMap> = {
  type: T;
  name?: string;
  attributes: NonNullable<CaseLabel['attributes']>;
  temporaryKey: string;
  hidden: boolean;
  data: InternalLabelDataMap[T];
};

/**
 * InternalLabel resresents one label data stored in browser memory.
 */
export type InternalLabel = {
  [T in keyof InternalLabelDataMap]: InternalLabelOf<T>;
}[keyof InternalLabelDataMap];

export const labelTypes: {
  [key in LabelType]: {
    icon: string;
    canConvertTo?: LabelType;
    allow2D: boolean;
  };
} = {
  voxel: { icon: 'circus-annotation-voxel', allow2D: false },
  cuboid: {
    icon: 'circus-annotation-cuboid',
    allow2D: false,
    canConvertTo: 'ellipsoid'
  },
  ellipsoid: {
    icon: 'circus-annotation-ellipsoid',
    allow2D: false,
    canConvertTo: 'cuboid'
  },
  rectangle: {
    icon: 'circus-annotation-rectangle',
    allow2D: true,
    canConvertTo: 'ellipse'
  },
  ellipse: {
    icon: 'circus-annotation-ellipse',
    allow2D: true,
    canConvertTo: 'rectangle'
  },
  point: { icon: 'circus-annotation-point', allow2D: true },
  ruler: { icon: 'circus-annotation-ruler', allow2D: true }
};

////////////////////////////////////////////////////////////////////////////////

export const createNewLabelData = <T extends LabelType>(
  type: T,
  appearance: LabelAppearance,
  viewer?: rs.Viewer
): InternalLabelDataOf<T> => {
  switch (type) {
    case 'voxel':
      return {
        type,
        data: { ...appearance, mask: new rs.VoxelCloud() }
      } as InternalLabelDataOf<T>;
    case 'cuboid':
    case 'ellipsoid': {
      const solidFigureAnnotaion = rs.createDefaultSolidFigureFromViewer(
        viewer,
        { type: type === 'ellipsoid' ? 'ellipsoid' : 'cuboid' }
      );
      return {
        type,
        data: {
          ...appearance,
          ...extractSolidFigureAnnotationData(solidFigureAnnotaion)
        }
      } as InternalLabelDataOf<T>;
    }
    case 'ellipse':
    case 'rectangle': {
      const planeFigureAnnotaion = rs.createDefaultPlaneFigureFromViewer(
        viewer,
        { type: type === 'ellipse' ? 'circle' : 'rectangle' }
      );
      return {
        type,
        data: {
          ...appearance,
          ...extractPlaneFigureAnnotationData(planeFigureAnnotaion)
        }
      } as InternalLabelDataOf<T>;
    }
    case 'point': {
      const pointAnnotaion = rs.createDefaultPointFromViewer(viewer, {});
      return {
        type,
        data: {
          ...appearance,
          ...extractPointAnnotationData(pointAnnotaion)
        }
      } as InternalLabelDataOf<T>;
    }
    case 'ruler': {
      const rulerAnnotaion = rs.createDefaultRulerFromViewer(viewer, {});
      return {
        type,
        data: {
          ...appearance,
          ...extractRulerAnnotationData(rulerAnnotaion)
        }
      } as InternalLabelDataOf<T>;
    }
    default:
      throw new Error('Unknown label type');
  }
};

export const externalLabelToInternal = async (
  label: CaseLabel
): Promise<InternalLabel> => {
  const common = {
    name: label.name ?? undefined,
    attributes: label.attributes ?? {},
    temporaryKey: generateUniqueId(),
    hidden: false
  };
  if (label.type !== 'voxel') return { ...label, ...common } as InternalLabel;

  const data = label.data;
  const mask = new rs.VoxelCloud();
  if (data.voxels !== null) {
    const buffer = await api<ArrayBuffer>(`blob/${data.voxels}`, {
      responseType: 'arraybuffer'
    });
    const volume = new rs.RawData(data.size, 'binary');
    volume.assign(buffer);
    mask.importVolume(volume, data.origin);
  }
  return {
    ...common,
    type: 'voxel',
    data: { mask, saved: data, color: data.color, alpha: data.alpha }
  };
};

async function saveVoxels(
  data: InternalVoxelLabelData
): Promise<ExternalVoxelLabelData> {
  const { mask, saved, alpha, color } = data;
  if (saved) return { ...saved, alpha, color };
  const packed = mask.exportVolume();
  if (!packed) return { voxels: null, alpha, color };
  const { volume, origin } = packed;
  const hash = await sha1(volume.data);
  await api('blob/' + hash, {
    method: 'put',
    handleErrors: true,
    data: gzipSync(new Uint8Array(volume.data)),
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'gzip'
    }
  });
  return { voxels: hash, origin, size: volume.getDimension(), alpha, color };
}

export const internalLabelToExternal = async (
  label: InternalLabel
): Promise<CaseLabel> => {
  const { temporaryKey, hidden, name, ...external } = label;
  if (external.type === 'voxel') {
    return { ...external, name, data: await saveVoxels(external.data) };
  }
  if (external.type === 'ruler') {
    const { origin, xAxis, yAxis } = external.data.section;
    const point = ([x, y, z]: number[]): Vector3D => [x, y, z];
    return {
      ...external,
      name,
      data: {
        ...external.data,
        section: {
          origin: point(origin),
          xAxis: point(xAxis),
          yAxis: point(yAxis)
        }
      }
    };
  }
  return { ...external, name };
};

const rgbaColor = (rgb: string, alpha: number): string =>
  rgb +
  Math.floor(alpha * 255)
    .toString(16)
    .padStart(2, '0');

export const buildAnnotation = (
  label: InternalLabel,
  appearance: LabelAppearance,
  isActive: boolean,
  editable: boolean
): rs.Annotation => {
  switch (label.type) {
    case 'voxel': {
      const cloud = label.data.mask.clone();
      cloud.color = appearance.color;
      cloud.alpha = appearance.alpha;
      cloud.active = editable && isActive;
      cloud.id = label.temporaryKey;
      return cloud;
    }
    case 'ellipsoid':
    case 'cuboid': {
      const fig =
        label.type === 'ellipsoid' ? new rs.Ellipsoid() : new rs.Cuboid();
      fig.editable = editable;
      fig.color = rgbaColor(appearance.color, appearance.alpha);
      fig.min = label.data.min;
      fig.max = label.data.max;
      fig.id = label.temporaryKey;
      return fig;
    }
    case 'ellipse':
    case 'rectangle': {
      const fig = new rs.PlaneFigure();
      fig.type = label.type === 'ellipse' ? 'circle' : 'rectangle';
      fig.editable = editable;
      fig.color = rgbaColor(appearance.color, appearance.alpha);
      fig.min = label.data.min;
      fig.max = label.data.max;
      fig.z = label.data.z;
      fig.id = label.temporaryKey;
      return fig;
    }
    case 'point': {
      const point = new rs.Point();
      point.id = label.temporaryKey;
      point.editable = editable;
      point.color = rgbaColor(appearance.color, appearance.alpha);
      point.location = label.data.location;
      return point;
    }
    case 'ruler': {
      const ruler = new rs.Ruler();
      ruler.id = label.temporaryKey;
      ruler.editable = editable;
      ruler.color = rgbaColor(appearance.color, appearance.alpha);
      ruler.section = label.data.section;
      ruler.start = label.data.start;
      ruler.end = label.data.end;
      if (label.data.labelPosition)
        ruler.labelPosition = label.data.labelPosition;
      return ruler;
    }
  }
};

const getCenterOfLabel = (
  composition: rs.Composition,
  label: InternalLabel
): Vector3D | undefined => {
  switch (label.type) {
    case 'voxel': {
      const src = composition.imageSource as rs.MprImageSource;
      if (!src || !src.metadata) return;

      const bounds = label.data.mask.getBoundingBox();
      if (!bounds) return;
      const { origin, size } = bounds;
      const { voxelSize } = src.metadata;

      return [
        (origin[0] + size[0] * 0.5) * voxelSize[0],
        (origin[1] + size[1] * 0.5) * voxelSize[1],
        (origin[2] + size[2] * 0.5) * voxelSize[2]
      ];
    }
    case 'cuboid':
    case 'ellipsoid': {
      const { min, max } = label.data;
      return [
        min[0] + (max[0] - min[0]) * 0.5,
        min[1] + (max[1] - min[1]) * 0.5,
        min[2] + (max[2] - min[2]) * 0.5
      ];
    }
    case 'rectangle':
    case 'ellipse': {
      const { min, max, z } = label.data;
      return [
        min[0] + (max[0] - min[0]) * 0.5,
        min[1] + (max[1] - min[1]) * 0.5,
        z
      ];
    }
    case 'point':
      return label.data.location;
    case 'ruler': {
      const { start, end } = label.data;
      return [
        start[0] + (end[0] - start[0]) * 0.5,
        start[1] + (end[1] - start[1]) * 0.5,
        start[2] + (end[2] - start[2]) * 0.5
      ];
    }
    default:
      throw new Error('Undefined label type');
  }
};

// Keep the entire saved field of view centered at a uniform physical scale.
function fitRulerSection(section: Section, [width, height]: Vector2D): Section {
  if (width <= 0 || height <= 0) return section;
  const { origin, xAxis, yAxis } = rs.vectorizeSection(section);
  const xSpacing = xAxis.length() / width;
  const ySpacing = yAxis.length() / height;
  if (xSpacing === ySpacing || !xSpacing || !ySpacing) return section;

  const axis = xSpacing < ySpacing ? xAxis : yAxis;
  const factor = Math.max(xSpacing, ySpacing) / Math.min(xSpacing, ySpacing);
  origin.addScaledVector(axis, (1 - factor) / 2);
  axis.multiplyScalar(factor);
  return {
    origin: origin.toArray(),
    xAxis: xAxis.toArray(),
    yAxis: yAxis.toArray()
  };
}

export const setRecommendedDisplay = (
  composition: rs.Composition,
  viewers: rs.Viewer[],
  label: InternalLabel
) => {
  switch (label.type) {
    case 'ruler': {
      const center = getCenterOfLabel(composition, label);
      const savedSection = label.data.section;
      const reproduceOrientation = detectOrthogonalSection(savedSection);
      viewers
        .filter(viewer => viewer.getComposition() === composition)
        .forEach(viewer => {
          const prevState = viewer.getState();
          if (!prevState) return;
          const section = fitRulerSection(savedSection, viewer.getResolution());
          switch (prevState.type) {
            case '2d': {
              viewer.setState(sectionTo2dViewState(prevState, section));
              break;
            }
            case 'mpr':
            case 'vr':
              {
                const orientation = detectOrthogonalSection(prevState.section);
                if (orientation === reproduceOrientation) {
                  viewer.setState({ ...prevState, section });
                } else {
                  focusBy(viewer, center);
                }
              }
              break;
            default: {
              throw new Error('Unsupported view state');
            }
          }
        });
      break;
    }
    default: {
      const center = getCenterOfLabel(composition, label);
      viewers
        .filter(viewer => viewer.getComposition() === composition)
        .forEach(viewer => focusBy(viewer, center));
    }
  }
};

const extractSolidFigureAnnotationData = (
  fig: rs.SolidFigure
): SolidFigureAnnotationData => {
  const { min, max } = fig;
  return { min: min! as Vector3D, max: max as Vector3D };
};

const extractPlaneFigureAnnotationData = (
  fig: rs.PlaneFigure
): PlaneFigureAnnotationData => {
  const { min, max, z } = fig;
  return { min: min! as Vector2D, max: max as Vector2D, z: z! };
};

const extractPointAnnotationData = (fig: rs.Point): PointAnnotationData => {
  const { location } = fig;
  return { location: location! as Vector3D };
};

const extractRulerAnnotationData = (fig: rs.Ruler): RulerAnnotationData => {
  const { section, start, end } = fig;
  return {
    section: section! as Section,
    start: start! as Vector3D,
    end: end! as Vector3D
  };
};
