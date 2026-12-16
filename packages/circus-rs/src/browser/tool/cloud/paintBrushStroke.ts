import type {
  Section,
  Vector2D,
  Vector3D
} from '../../../common/geometry/index.ts';
import type VoxelMaskData from '../../annotation/VoxelMaskData.ts';

// A second clip can turn an integer crossing into, e.g., 3.9999999999999996.
// Correct only rounding at a grid plane within the edge's coordinate range.
function interpolate(a: number, b: number, t: number) {
  const v = a + t * (b - a);
  const grid = Math.round(v);
  const error = 8 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(grid - v) <= error &&
    grid >= Math.min(a, b) &&
    grid <= Math.max(a, b)
    ? grid
    : v;
}

// Clip a convex polygon (including a segment or a point) to a half-space.
function clip(
  polygon: Vector3D[],
  axis: 1 | 2,
  limit: number,
  keepAbove: boolean
) {
  const result: Vector3D[] = [];
  let a = polygon[polygon.length - 1];
  for (const b of polygon) {
    const [low, high] = a[axis] < b[axis] ? [a, b] : [b, a];
    if (low[axis] < limit && limit < high[axis]) {
      const t = (limit - low[axis]) / (high[axis] - low[axis]);
      const p: Vector3D = [
        interpolate(low[0], high[0], t),
        interpolate(low[1], high[1], t),
        interpolate(low[2], high[2], t)
      ];
      p[axis] = limit;
      result.push(p);
    }
    if (keepAbove ? b[axis] >= limit : b[axis] <= limit) result.push(b);
    a = b;
  }
  return result;
}

function forEachSlab(
  polygon: Vector3D[],
  axis: 1 | 2,
  size: number,
  visit: (part: Vector3D[], index: number) => void
) {
  const coords = polygon.map(p => p[axis]);
  const min = Math.min(...coords);
  const max = Math.max(...coords);
  const last = Math.min(size - 1, Math.floor(max));
  for (let i = Math.max(0, Math.floor(min)); i <= last; i++) {
    let part = polygon;
    if (min < i) part = clip(part, axis, i, true);
    if (max > i + 1) part = clip(part, axis, i + 1, false);
    visit(part, i);
  }
}

/** Paint the zero-thickness area swept by the square brush in the MPR plane. */
export default function paintBrushStroke(
  mask: VoxelMaskData,
  size: Vector3D,
  section: Section,
  resolution: Vector2D,
  start: Vector2D,
  end: Vector2D,
  width: number,
  value: number
) {
  const [sx, sy] = start;
  const [ex, ey] = end;
  const radius = Math.floor((width - 1) / 2);
  const dx = ex >= sx ? radius : -radius;
  const dy = ey >= sy ? radius : -radius;
  const { origin, xAxis, yAxis } = section;
  const u = xAxis.map(n => n / resolution[0]);
  const v = yAxis.map(n => n / resolution[1]);
  const point = (x: number, y: number): Vector3D => [
    origin[0] + y * v[0] + x * u[0],
    origin[1] + y * v[1] + x * u[1],
    origin[2] + y * v[2] + x * u[2]
  ];

  // Follow the convex hull of the two squares in screen order.
  const polygon =
    radius === 0
      ? [point(sx, sy), point(ex, ey)]
      : [
          point(sx - dx, sy - dy),
          point(sx + dx, sy - dy),
          point(ex + dx, ey - dy),
          point(ex + dx, ey + dy),
          point(ex - dx, ey + dy),
          point(sx - dx, sy + dy)
        ];

  // Clipping preserves convexity, so each voxel row contains a single X span.
  forEachSlab(polygon, 2, size[2], (slice, z) => {
    forEachSlab(slice, 1, size[1], (row, y) => {
      // A convex set misses the half-open row only if it lies entirely on
      // one excluded face. Apply the same test to its rightmost edge.
      const excluded = (points: Vector3D[]) =>
        points.every(p => p[1] === y + 1) || points.every(p => p[2] === z + 1);
      if (excluded(row)) return;
      const xs = row.map(p => p[0]);
      const first = Math.max(0, Math.floor(Math.min(...xs)));
      const max = Math.max(...xs);
      let last = Math.floor(max);
      if (last === max && excluded(row.filter(p => p[0] === max))) last--;
      mask.writeSpan(value, first, Math.min(last, size[0] - 1), y, z);
    });
  });
}
