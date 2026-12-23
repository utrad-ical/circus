import {
  CCL3D6,
  CCL3D26,
  holeFilling2D,
  holeFilling3D,
  intersliceInterpolation,
  RawData,
  type Structure,
  type Vector3D
} from '@utrad-ical/circus-rs';
import { rankComponents, type CclOptions } from './ccl-processor.ts';
import {
  combineMasks,
  type MaskOperation,
  type PackedMask
} from './combineMasks.ts';
import { applyMorphology } from './ed-processor.ts';
import {
  fillHoles,
  processSlices,
  type HoleFillingOptions,
  type IntersliceInterpolationOptions
} from './sliceProcessing.ts';

export type VoxelOperation =
  | { type: 'ccl'; options: CclOptions }
  | { type: 'filling'; options: HoleFillingOptions }
  | { type: 'interpolation'; options: IntersliceInterpolationOptions }
  | { type: 'erosion' | 'dilation'; options: Structure };

export type VoxelJob = { name: string } & (
  | (VoxelOperation & { mask: PackedMask })
  | ({ type: 'booleanOperations' } & MaskOperation)
);

export type VoxelResult = { name: string; mask: PackedMask };

// Pack one label in source coordinates, cropping CCL results to their bounds.
const packLabel = (
  data: Uint8Array | Uint16Array,
  size: Vector3D,
  origin: Vector3D,
  id = 1,
  min: Vector3D = [0, 0, 0],
  max: Vector3D = [size[0] - 1, size[1] - 1, size[2] - 1]
): PackedMask => {
  const [x0, y0, z0] = min;
  const volume = new RawData(
    [max[0] - x0 + 1, max[1] - y0 + 1, max[2] - z0 + 1],
    'binary'
  );
  for (let z = z0; z <= max[2]; z++) {
    for (let y = y0; y <= max[1]; y++) {
      const row = size[0] * (y + size[1] * z);
      for (let x = x0; x <= max[0]; x++) {
        if (data[row + x] === id)
          volume.writePixelAt(1, x - x0, y - y0, z - z0);
      }
    }
  }
  return {
    data: volume.data,
    size: volume.getDimension(),
    origin: [origin[0] + x0, origin[1] + y0, origin[2] + z0]
  };
};

/** Shared by the worker and the synchronous fallback. */
export const processVoxels = (job: VoxelJob): VoxelResult[] => {
  const { name } = job;
  if (job.type === 'booleanOperations') {
    return [{ name, mask: combineMasks(job) }];
  }

  // Preserve the nonempty grid used for empty input masks.
  const volume = new RawData(job.mask?.size ?? [16, 16, 16], 'binary');
  if (job.mask) volume.assign(job.mask.data);
  const origin: Vector3D = job.mask?.origin ?? [0, 0, 0];
  const size = volume.getDimension();
  volume.convert('uint8', v => v);
  const input = new Uint8Array(volume.data);

  switch (job.type) {
    case 'ccl': {
      const { neighbors, bufferSize, maxOutputComponents } = job.options;
      const label = neighbors === 6 ? CCL3D6 : CCL3D26;
      const result = label(input, ...size, bufferSize);
      const groups = rankComponents(result, maxOutputComponents);
      return groups.map(({ name, min, max }, i) => ({
        name,
        mask: packLabel(result.labelMap, size, origin, i + 1, min, max)
      }));
    }
    case 'filling': {
      const { dimension, orientation } = job.options;
      const fill = dimension === 3 ? holeFilling3D : holeFilling2D;
      const data = fillHoles(input, size, job.options, fill);
      const suffix = dimension === 2 ? ` (${orientation})` : '';
      return [
        {
          name: `${name}: ${dimension}D hole filling${suffix}`,
          mask: packLabel(data, size, origin)
        }
      ];
    }
    case 'interpolation': {
      const { orientation, mode } = job.options;
      const data = processSlices(
        input,
        size,
        orientation,
        (voxels, ...dimensions) =>
          intersliceInterpolation(voxels, ...dimensions, mode)
      );
      return [
        { name: `interpolated ${name}`, mask: packLabel(data, size, origin) }
      ];
    }
    case 'erosion':
    case 'dilation': {
      const result = applyMorphology(job.type, input, size, job.options);
      const [x, y, z] = result.offset;
      return [
        {
          name: job.type === 'erosion' ? `eroded ${name}` : `dilated ${name}`,
          mask: packLabel(result.data, result.size, [
            origin[0] + x,
            origin[1] + y,
            origin[2] + z
          ])
        }
      ];
    }
  }
};

export type VoxelResponse = { results: VoxelResult[] } | { error: string };
