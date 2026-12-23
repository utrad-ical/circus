import {
  dilation,
  erosion,
  type Structure,
  type Vector3D
} from '@utrad-ical/circus-rs';

export const applyMorphology = (
  operation: 'erosion' | 'dilation',
  input: Uint8Array,
  size: Vector3D,
  structure: Structure
): { data: Uint8Array; size: Vector3D; offset: Vector3D } => {
  if (operation === 'erosion') {
    return {
      data: erosion(input, ...size, structure),
      size,
      offset: [0, 0, 0]
    };
  }

  // Allow dilation to grow beyond the exported mask in every direction.
  const [width, height, depth] = size;
  const dx = Math.floor(structure.width / 2);
  const dy = Math.floor(structure.height / 2);
  const dz = Math.floor(structure.nSlices / 2);
  const paddedSize: Vector3D = [
    width + 2 * dx,
    height + 2 * dy,
    depth + 2 * dz
  ];
  const [w, h, d] = paddedSize;
  const padded = new Uint8Array(w * h * d);
  for (let z = 0; z < depth; z++) {
    for (let y = 0; y < height; y++) {
      const start = width * (y + height * z);
      padded.set(
        input.subarray(start, start + width),
        dx + w * (y + dy + h * (z + dz))
      );
    }
  }
  return {
    data: dilation(padded, ...paddedSize, structure),
    size: paddedSize,
    offset: [-dx, -dy, -dz]
  };
};
