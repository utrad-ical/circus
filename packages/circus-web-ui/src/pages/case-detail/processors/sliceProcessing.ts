import type { Vector3D, holeFilling2D } from '@utrad-ical/circus-rs';

// Keep the existing option key and generated label names.
export const orientations = {
  Axial: 'Axial',
  Coronal: 'Coronal',
  Sagital: 'Sagittal'
};
type Orientation = keyof typeof orientations;

export interface HoleFillingOptions {
  dimension: 2 | 3;
  neighbors: 4 | 8 | 6 | 26;
  orientation: Orientation;
  bufferSize: number;
}

export interface IntersliceInterpolationOptions {
  orientation: Orientation;
  mode: 'Single' | 'Multi';
}

/** Process contiguous slices, then restore the source voxel order. */
export const processSlices = (
  input: Uint8Array,
  size: Vector3D,
  orientation: Orientation,
  process: (voxels: Uint8Array, ...size: Vector3D) => Uint8Array
): Uint8Array => {
  if (orientation === 'Axial') return process(input, ...size);

  const [width, height, depth] = size;
  const coronal = orientation === 'Coronal';
  const transpose = (source: Uint8Array, reverse: boolean) => {
    const target = new Uint8Array(source.length);
    let index = 0;
    for (let z = 0; z < depth; z++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++, index++) {
          const other = coronal
            ? z + depth * (x + width * y)
            : y + height * (z + depth * x);
          if (reverse) target[index] = source[other];
          else target[other] = source[index];
        }
      }
    }
    return target;
  };
  const slices = transpose(input, false);
  const result = coronal
    ? process(slices, depth, width, height)
    : process(slices, height, depth, width);
  return transpose(result, true);
};

export const fillHoles = (
  input: Uint8Array,
  size: Vector3D,
  options: HoleFillingOptions,
  fill: typeof holeFilling2D
) => {
  const { dimension, orientation, neighbors, bufferSize } = options;
  return processSlices(
    input,
    size,
    dimension === 3 ? 'Axial' : orientation,
    (voxels, ...dimensions) =>
      fill(voxels, ...dimensions, neighbors, bufferSize).result
  );
};
