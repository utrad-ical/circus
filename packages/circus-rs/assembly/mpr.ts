// One instance per volume. The host owns the ranges after the initial memory pages.
// Keep section sampling independent of the DICOM transport and canvas.
let voxels: usize;
let nx: i32, ny: i32, nz: i32;
let format: i32;
let lut: usize;
// Until transfer completes, the bitmap after the LUT marks received slices.
let complete: bool = false;
export function finish(): void {
  complete = true;
}
let lastWidth: f64 = -1,
  lastLevel: f64;

export function configure(
  data: usize,
  table: usize,
  x: i32,
  y: i32,
  z: i32,
  type: i32
): void {
  voxels = data;
  lut = table;
  nx = x;
  ny = y;
  nz = z;
  format = type;
}

// Signed bytes per sample (negative for signed formats).
@inline
function read(index: i32): i32 {
  if (format == -2) return load<i16>(voxels + 2 * index);
  if (format == 2) return load<u16>(voxels + 2 * index);
  if (format == -1) return load<i8>(voxels + index);
  return load<u8>(voxels + index);
}

@inline
function rgba(gray: u32): u32 {
  return 0xff000000 | (gray * 0x010101);
}

function prepareWindow(width: f64, level: f64): void {
  if (width == lastWidth && level == lastLevel) return;
  lastWidth = width;
  lastLevel = level;
  const scale = 255.0 / width;
  for (let i = 0; i < 65536; i++) {
    const value = format < 0 ? i32(i16(i)) : i;
    const intensity = (value - level + width * 0.5) * scale;
    store<u8>(lut + i, u8(Math.min(255, Math.max(0, intensity + 0.5))));
  }
}

@inline
function inside(x: f64, y: f64, z: f64): bool {
  return x >= 0 && x < nx && y >= 0 && y < ny && z >= 0 && z < nz;
}

@inline
function insideLinear(x: f64, y: f64, z: f64): bool {
  // RawData clamps the outermost face to the last voxel for interpolation.
  return x >= 0 && x <= nx && y >= 0 && y <= ny && z >= 0 && z <= nz;
}

@inline
function indexOf(x: i32, y: i32, z: i32): i32 {
  return x + nx * (y + ny * z);
}

@inline
function lookup(index: i32): u32 {
  if (!complete && !loaded(index / (nx * ny))) return rgba(0);
  const value = read(index);
  return rgba(load<u8>(lut + (value & 65535)));
}

@inline
function loaded(slice: i32): bool {
  return load<u8>(lut + 65536 + slice) != 0;
}

@inline
function canInterpolate(z: f64): bool {
  return loaded(i32(z)) && (i32(z) == z || loaded(i32(z) + 1));
}

// Interpolate two pixels at once, retaining double precision throughout.
// The two lanes may refer to non-adjacent voxels on an oblique plane.
@inline
function gather(i: i32, j: i32): v128 {
  return f64x2.replace_lane(f64x2.splat(f64(read(i))), 1, f64(read(j)));
}

@inline
function mix(a: v128, b: v128, f: v128): v128 {
  return f64x2.add(f64x2.mul(a, f64x2.sub(f64x2.splat(1), f)), f64x2.mul(b, f));
}

// A 32-bit load picks up both X neighbors. The last voxel and
// other sample formats take the bounds-checked path below.
@inline
function horizontal(i: i32, j: i32, dx: i32, ex: i32, a: v128): v128 {
  if (abs(format) == 2 && dx == 1 && ex == 1) {
    const samples = v128.load32_lane(
      voxels + 2 * j,
      v128.load32_zero(voxels + 2 * i),
      1
    );
    const values =
      format < 0
        ? i32x4.extend_low_i16x8_s(samples)
        : i32x4.extend_low_i16x8_u(samples);
    return mix(
      f64x2.convert_low_i32x4_s(i32x4.shuffle(values, values, 0, 2, 0, 0)),
      f64x2.convert_low_i32x4_s(i32x4.shuffle(values, values, 1, 3, 0, 0)),
      a
    );
  }
  return mix(gather(i, j), gather(i + dx, j + ex), a);
}

@inline
function plane(
  i: i32,
  j: i32,
  dx: i32,
  ex: i32,
  dy: i32,
  ey: i32,
  a: v128,
  b: v128
): v128 {
  const top = horizontal(i, j, dx, ex, a);
  const bottom = horizontal(i + dy, j + ey, dx, ex, a);
  return mix(top, bottom, b);
}

@inline
function clampCenter(x: f64, size: i32): f64 {
  return Math.min(size - 1, Math.max(0, x - 0.5));
}

@inline
function weights(x: f64, y: f64): v128 {
  return f64x2.replace_lane(f64x2.splat(x), 1, y);
}

function interpolate(
  out: usize,
  x: f64,
  y: f64,
  z: f64,
  u: f64,
  v: f64,
  w: f64,
  width: f64,
  level: f64
): void {
  let first = insideLinear(x, y, z);
  let second = insideLinear(u, v, w);
  if (!first && !second) {
    store<u64>(out, 0xff000000ff000000);
    return;
  }
  x = clampCenter(x, nx);
  y = clampCenter(y, ny);
  z = clampCenter(z, nz);
  u = clampCenter(u, nx);
  v = clampCenter(v, ny);
  w = clampCenter(w, nz);
  if (!complete) {
    first = first && canInterpolate(z);
    second = second && canInterpolate(w);
  }
  const i = indexOf(i32(x), i32(y), i32(z));
  const j = indexOf(i32(u), i32(v), i32(w));
  const dx = i32(x) + 1 < nx ? 1 : 0,
    ex = i32(u) + 1 < nx ? 1 : 0;
  const dy = i32(y) + 1 < ny ? nx : 0,
    ey = i32(v) + 1 < ny ? nx : 0;
  const a = weights(x - i32(x), u - i32(u));
  const b = weights(y - i32(y), v - i32(v));
  let value = plane(i, j, dx, ex, dy, ey, a, b);
  if (z != i32(z) || w != i32(w)) {
    const k = i + (i32(z) + 1 < nz ? nx * ny : 0);
    const l = j + (i32(w) + 1 < nz ? nx * ny : 0);
    value = mix(
      value,
      plane(k, l, dx, ex, dy, ey, a, b),
      weights(z - i32(z), w - i32(w))
    );
  }
  writePair(out, value, width, level, first, second);
}

@inline
function writePair(
  out: usize,
  value: v128,
  width: f64,
  level: f64,
  first: bool,
  second: bool
): void {
  const adjusted = f64x2.add(
    f64x2.sub(value, f64x2.splat(level)),
    f64x2.splat(width * 0.5)
  );
  const scaled = f64x2.add(
    f64x2.mul(adjusted, f64x2.splat(255.0 / width)),
    f64x2.splat(0.5)
  );
  const gray = i32x4.trunc_sat_f64x2_u_zero(
    f64x2.pmin(f64x2.splat(255), scaled)
  );
  store<u32>(out, rgba(first ? i32x4.extract_lane(gray, 0) : 0));
  store<u32>(out + 4, rgba(second ? i32x4.extract_lane(gray, 1) : 0));
}

// For orthogonal sections, column offsets are independent of the row.
// Use the scratch area following the output, including one spare column.
function orthogonal(
  out: usize,
  cols: i32,
  rows: i32,
  ox: f64,
  oy: f64,
  oz: f64,
  ux: f64,
  uy: f64,
  vy: f64,
  vz: f64
): void {
  const sagittal = ux == 0;
  const offsets = out + cols * rows * 4 + 4;
  for (let c = 0; c < cols; c++) {
    const t = (sagittal ? oy : ox) + (c + 0.5) * (sagittal ? uy : ux);
    const limit = sagittal ? ny : nx;
    const valid = t >= 0 && t < limit;
    store<i32>(offsets + c * 4, valid ? i32(t) * (sagittal ? nx : 1) : -1);
  }
  for (let r = 0; r < rows; r++) {
    const y = sagittal ? 0.0 : oy + (r + 0.5) * vy;
    const z = oz + (r + 0.5) * vz;
    const x = sagittal ? ox : 0.0;
    const base = inside(x, y, z) ? indexOf(i32(x), i32(y), i32(z)) : -1;
    for (let c = 0; c < cols; c++) {
      const offset = load<i32>(offsets + c * 4);
      const color = base < 0 || offset < 0 ? rgba(0) : lookup(base + offset);
      store<u32>(out + c * 4, color);
    }
    out += cols * 4;
  }
}

// Cache neighbors and weights along X (axial, coronal) or Y (sagittal).
// Clamping the lower index to nx - 2 makes 32-bit loads safe at the right edge.
function alignedLinear(
  out: usize,
  cols: i32,
  rows: i32,
  ox: f64,
  oy: f64,
  oz: f64,
  ux: f64,
  uy: f64,
  vy: f64,
  vz: f64,
  width: f64,
  level: f64
): void {
  const offsets = out + cols * rows * 4 + 4;
  const factors = offsets + (cols + 1) * 4;
  const sagittal = ux == 0;
  const size = sagittal ? ny : nx;
  for (let c = 0; c <= cols; c++) {
    const t = (sagittal ? oy : ox) + (c + 0.5) * (sagittal ? uy : ux);
    const pos = clampCenter(t, size);
    const i = min(i32(pos), size - 2);
    store<i32>(
      offsets + c * 4,
      t >= 0 && t <= size ? i * (sagittal ? nx : 1) : -1
    );
    store<f64>(factors + c * 8, pos - i);
  }
  for (let r = 0; r < rows; r++) {
    const px = sagittal ? ox : 0.0;
    const py = sagittal ? 0.0 : oy + (r + 0.5) * vy;
    const pz = oz + (r + 0.5) * vz;
    const x = clampCenter(px, nx);
    const y = clampCenter(py, ny);
    const z = clampCenter(pz, nz);
    const valid = insideLinear(px, py, pz) && (complete || canInterpolate(z));
    const ix = min(i32(x), nx - 2);
    const iy = min(i32(y), ny - 2);
    const base = indexOf(ix, iy, i32(z));
    const rowWeight = f64x2.splat(sagittal ? x - ix : y - iy);
    for (let c = 0; c < cols; c += 2) {
      const left = load<i32>(offsets + c * 4);
      const right = load<i32>(offsets + c * 4 + 4);
      const i = base + max(0, left);
      const j = base + max(0, right);
      const colWeight = v128.load(factors + c * 8);
      const a = sagittal ? rowWeight : colWeight;
      const b = sagittal ? colWeight : rowWeight;
      let value = plane(i, j, 1, 1, nx, nx, a, b);
      if (z != i32(z)) {
        const dz = nx * ny;
        const next = plane(i + dz, j + dz, 1, 1, nx, nx, a, b);
        value = mix(value, next, f64x2.splat(z - i32(z)));
      }
      writePair(
        out + c * 4,
        value,
        width,
        level,
        valid && left >= 0,
        valid && right >= 0
      );
    }
    out += cols * 4;
  }
}

// Sample output pixel centers, as in the WebGL fragment shader.
// Output has room for one extra pixel at the end of odd-width rows.
export function render(
  out: usize,
  cols: i32,
  rows: i32,
  ox: f64,
  oy: f64,
  oz: f64,
  ux: f64,
  uy: f64,
  uz: f64,
  vx: f64,
  vy: f64,
  vz: f64,
  width: f64,
  level: f64,
  linear: bool
): void {
  if (!linear) prepareWindow(width, level);
  if (vx == 0 && uz == 0 && ((uy == 0 && ux != 0) || (ux == 0 && vy == 0))) {
    if (!linear) {
      orthogonal(out, cols, rows, ox, oy, oz, ux, uy, vy, vz);
      return;
    }
    if (nx > 1 && ny > 1) {
      alignedLinear(out, cols, rows, ox, oy, oz, ux, uy, vy, vz, width, level);
      return;
    }
  }
  for (let r = 0; r < rows; r++) {
    const x = ox + (r + 0.5) * vx;
    const y = oy + (r + 0.5) * vy;
    const z = oz + (r + 0.5) * vz;
    if (linear) {
      for (let c = 0; c < cols; c += 2) {
        const a = c + 0.5,
          b = c + 1.5;
        interpolate(
          out + c * 4,
          x + a * ux,
          y + a * uy,
          z + a * uz,
          x + b * ux,
          y + b * uy,
          z + b * uz,
          width,
          level
        );
      }
    } else {
      for (let c = 0; c < cols; c++) {
        const a = c + 0.5;
        const px = x + a * ux,
          py = y + a * uy,
          pz = z + a * uz;
        const color = inside(px, py, pz)
          ? lookup(indexOf(i32(px), i32(py), i32(pz)))
          : rgba(0);
        store<u32>(out + c * 4, color);
      }
    }
    out += cols * 4;
  }
}
