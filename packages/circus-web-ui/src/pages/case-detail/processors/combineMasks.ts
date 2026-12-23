import { RawData } from '@utrad-ical/circus-rs';
import type { Box, Vector3D } from '@utrad-ical/circus-rs';
import type { BooleanOperationType } from './booleanOperationsProcessor.ts';

export type PackedMask = (Box & { data: ArrayBuffer }) | null;
export type MaskOperation = {
  left: PackedMask;
  right: PackedMask;
  operation: BooleanOperationType;
};

// Only packed buffers cross the worker boundary. Keep the operation in source coordinates.
export const combineMasks = ({
  left,
  right,
  operation
}: MaskOperation): PackedMask => {
  if (!left || !right) {
    if (operation === 'intersect') return null;
    return operation === 'add' ? (left ?? right) : left;
  }

  const origin: Vector3D = [...left.origin];
  const size: Vector3D = [...left.size];
  if (operation !== 'subtract') {
    const lower = operation === 'add' ? Math.min : Math.max;
    const upper = operation === 'add' ? Math.max : Math.min;
    for (let i = 0; i < 3; i++) {
      origin[i] = lower(left.origin[i], right.origin[i]);
      size[i] =
        upper(left.origin[i] + left.size[i], right.origin[i] + right.size[i]) -
        origin[i];
      if (size[i] <= 0) return null;
    }
  }

  const result = new RawData(size, 'binary');
  const copy = (
    input: NonNullable<PackedMask>,
    combine?: (b: number, a: number) => number
  ) => {
    const src = new RawData(input.size, 'binary');
    src.assign(input.data);
    const offset = input.origin.map((n, i) => n - origin[i]) as Vector3D;
    result.copy(src, undefined, offset, combine);
  };
  copy(left);
  copy(right, (b, a) => {
    switch (operation) {
      case 'add':
        return a | b;
      case 'subtract':
        return a & ~b;
      case 'intersect':
        return a & b;
    }
  });
  return { origin, size, data: result.data };
};
