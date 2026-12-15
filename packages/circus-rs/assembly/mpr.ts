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

// The LUT indexes both signed and unsigned samples by their raw bits.
@inline
function color16(i: i32): u32 {
  return rgba(load<u8>(lut + load<u16>(voxels + 2 * i)));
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
    return mix16(i, j, a);
  }
  return mix(gather(i, j), gather(i + dx, j + ex), a);
}

@inline
function mix16(i: i32, j: i32, a: v128): v128 {
  const samples = v128.load32_lane(
    voxels + 2 * j,
    v128.load32_zero(voxels + 2 * i),
    1
  );
  const left =
    format < 0
      ? i32x4.shr_s(i32x4.shl(samples, 16), 16)
      : v128.and(samples, i32x4.splat(65535));
  const right =
    format < 0 ? i32x4.shr_s(samples, 16) : i32x4.shr_u(samples, 16);
  return mix(
    f64x2.convert_low_i32x4_s(left),
    f64x2.convert_low_i32x4_s(right),
    a
  );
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
function pair(x: f64, y: f64): v128 {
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
  const a = pair(x - i32(x), u - i32(u));
  const b = pair(y - i32(y), v - i32(v));
  let value = plane(i, j, dx, ex, dy, ey, a, b);
  if (z != i32(z) || w != i32(w)) {
    const k = i + (i32(z) + 1 < nz ? nx * ny : 0);
    const l = j + (i32(w) + 1 < nz ? nx * ny : 0);
    value = mix(
      value,
      plane(k, l, dx, ex, dy, ey, a, b),
      pair(z - i32(z), w - i32(w))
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
  if (first && second) {
    const rgb = i32x4.mul(gray, i32x4.splat(0x010101));
    v128.store64_lane(out, v128.or(rgb, i32x4.splat(0xff000000)), 0);
    return;
  }
  store<u32>(out, rgba(first ? i32x4.extract_lane(gray, 0) : 0));
  store<u32>(out + 4, rgba(second ? i32x4.extract_lane(gray, 1) : 0));
}

// A column always samples the same X (axial/coronal) or Y (sagittal).
// Reuse the output row when successive rows hit the same source voxels.
function alignedNearest(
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
  const limit = sagittal ? ny : nx;
  let start = cols,
    end = 0;
  for (let c = 0; c < cols; c++) {
    const t = (sagittal ? oy : ox) + (c + 0.5) * (sagittal ? uy : ux);
    if (t >= 0 && t < limit) {
      start = min(start, c);
      end = c + 1;
      store<i32>(offsets + c * 4, i32(t) * (sagittal ? nx : 1));
    }
  }
  let previous = -2;
  for (let r = 0; r < rows; r++) {
    const y = sagittal ? 0.0 : oy + (r + 0.5) * vy;
    const z = oz + (r + 0.5) * vz;
    const x = sagittal ? ox : 0.0;
    const base =
      inside(x, y, z) && (complete || loaded(i32(z)))
        ? indexOf(i32(x), i32(y), i32(z))
        : -1;
    if (base == previous) {
      memory.copy(out, out - cols * 4, cols * 4);
    } else if (base < 0 || start >= end) {
      black(out, cols);
    } else {
      black(out, start);
      if (abs(format) == 2) {
        for (let c = start; c < end; c++) {
          const i = base + load<i32>(offsets + c * 4);
          store<u32>(out + c * 4, color16(i));
        }
      } else {
        for (let c = start; c < end; c++) {
          const i = base + load<i32>(offsets + c * 4);
          store<u32>(out + c * 4, rgba(load<u8>(lut + (read(i) & 65535))));
        }
      }
      black(out + end * 4, cols - end);
    }
    previous = base;
    out += cols * 4;
  }
}

function black(out: usize, cols: i32): void {
  for (let c = 0; c < cols; c++) store<u32>(out + 4 * c, rgba(0));
}

// Intermediate rows retain full precision. Complete the X interpolation
// before Y even in a sagittal view, matching RawData's rounding order.
function resampleRow(
  dest: usize,
  base: i32,
  cols: i32,
  offsets: usize,
  factors: usize,
  sagittal: bool,
  fixed: f64
): void {
  const f = f64x2.splat(fixed);
  for (let c = 0; c < cols; c += 2) {
    const i = base + load<i32>(offsets + c * 4);
    const j = base + load<i32>(offsets + c * 4 + 4);
    const w = v128.load(factors + c * 8);
    let value: v128;
    if (fixed == 0) {
      value = sagittal
        ? mix(gather(i, j), gather(i + nx, j + nx), w)
        : horizontal(i, j, 1, 1, w);
    } else {
      value = plane(i, j, 1, 1, nx, nx, sagittal ? f : w, sagittal ? w : f);
    }
    v128.store(dest + 8 * c, value);
  }
}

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
  const sagittal = ux == 0;
  const axial = vy != 0;
  const fixed = axial ? oz : sagittal ? ox : oy;
  const depth = axial ? nz : sagittal ? nx : ny;
  if (fixed < 0 || fixed > depth) {
    black(out, cols * rows);
    return;
  }
  const pos = clampCenter(fixed, depth);
  const layer = i32(pos);
  const fraction = pos - layer;
  const base = layer * (axial ? nx * ny : sagittal ? 1 : nx);
  const stride = axial ? nx : nx * ny;
  const offsets = out + cols * rows * 4 + 4;
  const factors = offsets + (cols + 1) * 4;
  const size = sagittal ? ny : nx;
  let start = cols,
    end = 0;
  for (let c = 0; c < cols; c++) {
    const t = (sagittal ? oy : ox) + (c + 0.5) * (sagittal ? uy : ux);
    if (t >= 0 && t <= size) {
      start = min(c, start);
      end = c + 1;
      const p = clampCenter(t, size);
      const i = min(i32(p), size - 2);
      store<i32>(offsets + 4 * (c - start), i * (sagittal ? nx : 1));
      store<f64>(factors + 8 * (c - start), p - i);
    }
  }
  if (start >= end) {
    black(out, cols * rows);
    return;
  }
  const count = end - start;
  store<i32>(offsets + 4 * count, 0);
  store<f64>(factors + 8 * count, 0);
  const buffers = factors + (cols + 1) * 8;
  const bytes = (cols + 1) * 8;
  // Between axial slices, interpolate Y on each slice before mixing in Z.
  const between = axial && fraction != 0;
  const fixedWeight = f64x2.splat(fraction);
  let even = -1,
    odd = -1;
  for (let r = 0; r < rows; r++) {
    const t = axial ? oy + (r + 0.5) * vy : oz + (r + 0.5) * vz;
    const limit = axial ? ny : nz;
    const p = clampCenter(t, limit);
    if (t < 0 || t > limit || (!complete && !canInterpolate(axial ? pos : p))) {
      black(out, cols);
      out += cols * 4;
      continue;
    }
    const lo = i32(p);
    const hi = p == lo ? lo : lo + 1;
    // Consecutive source rows occupy opposite slots, also when paging backwards.
    for (let index = lo; index <= hi; index++) {
      const slot = index & 1;
      if ((slot == 0 ? even : odd) == index) continue;
      const addr = buffers + slot * bytes;
      const from = base + index * stride;
      resampleRow(
        addr,
        from,
        count,
        offsets,
        factors,
        sagittal,
        axial ? 0 : fraction
      );
      if (between)
        resampleRow(
          addr + 2 * bytes,
          from + nx * ny,
          count,
          offsets,
          factors,
          false,
          0
        );
      if (slot == 0) even = index;
      else odd = index;
    }
    const top = buffers + (lo & 1) * bytes;
    const bottom = buffers + (hi & 1) * bytes;
    const weight = f64x2.splat(p - lo);
    black(out, start);
    for (let c = 0; c < count; c += 2) {
      const a = top + c * 8,
        b = bottom + c * 8;
      let value = mix(v128.load(a), v128.load(b), weight);
      if (between) {
        const next = mix(
          v128.load(a + 2 * bytes),
          v128.load(b + 2 * bytes),
          weight
        );
        value = mix(value, next, fixedWeight);
      }
      writePair(out + (start + c) * 4, value, width, level, true, true);
    }
    black(out + end * 4, cols - end);
    out += cols * 4;
  }
}

// Within an interior span, all eight neighbors exist for each pixel.
@inline
function interior(x: f64, y: f64, z: f64): bool {
  return (
    x >= 0.5 &&
    x < nx - 0.5 &&
    y >= 0.5 &&
    y < ny - 0.5 &&
    z >= 0.5 &&
    z < nz - 0.5
  );
}

function renderInterior16(
  dest: usize,
  start: i32,
  end: i32,
  x: f64,
  y: f64,
  z: f64,
  ux: f64,
  uy: f64,
  uz: f64,
  width: f64,
  level: f64,
  linear: bool
): void {
  const half = f64x2.splat(linear ? 0.5 : 0.0);
  const slice = nx * ny;
  const vx = f64x2.splat(x),
    vy = f64x2.splat(y),
    vz = f64x2.splat(z);
  const dx = f64x2.splat(ux),
    dy = f64x2.splat(uy),
    dz = f64x2.splat(uz);
  const sx = f64x2.splat(nx),
    sy = f64x2.splat(slice);
  let t = pair(start + 0.5, start + 1.5);
  for (let c = start; c < end; c += 2) {
    const px = f64x2.sub(f64x2.add(vx, f64x2.mul(t, dx)), half);
    const py = f64x2.sub(f64x2.add(vy, f64x2.mul(t, dy)), half);
    const pz = f64x2.sub(f64x2.add(vz, f64x2.mul(t, dz)), half);
    const ix = f64x2.floor(px);
    const iy = f64x2.floor(py);
    const iz = f64x2.floor(pz);
    const offsets = i32x4.trunc_sat_f64x2_s_zero(
      f64x2.add(ix, f64x2.add(f64x2.mul(iy, sx), f64x2.mul(iz, sy)))
    );
    const i = i32x4.extract_lane(offsets, 0),
      j = i32x4.extract_lane(offsets, 1);
    t = f64x2.add(t, f64x2.splat(2));
    if (!linear) {
      store<u32>(dest + 4 * c, color16(i));
      store<u32>(dest + 4 * c + 4, color16(j));
      continue;
    }
    const a = f64x2.sub(px, ix),
      b = f64x2.sub(py, iy);
    const low = mix(mix16(i, j, a), mix16(i + nx, j + nx, a), b);
    const high = mix(
      mix16(i + slice, j + slice, a),
      mix16(i + slice + nx, j + slice + nx, a),
      b
    );
    writePair(
      dest + 4 * c,
      mix(low, high, f64x2.sub(pz, iz)),
      width,
      level,
      true,
      true
    );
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
      alignedNearest(out, cols, rows, ox, oy, oz, ux, uy, vy, vz);
      return;
    }
    if (nx > 1 && ny > 1 && (vy == 0 || vz == 0)) {
      alignedLinear(out, cols, rows, ox, oy, oz, ux, uy, vy, vz, width, level);
      return;
    }
  }
  for (let r = 0; r < rows; r++) {
    const x = ox + (r + 0.5) * vx;
    const y = oy + (r + 0.5) * vy;
    const z = oz + (r + 0.5) * vz;
    // Coordinates vary linearly along the row. Check block endpoints once
    // and leave blocks touching an image edge to the clamping sampler.
    for (let start = 0; start < cols; start += 32) {
      const end = min(start + 32, cols);
      const first = start + 0.5,
        last = end - 0.5;
      const xa = x + first * ux,
        ya = y + first * uy,
        za = z + first * uz;
      const xb = x + last * ux,
        yb = y + last * uy,
        zb = z + last * uz;
      if (
        (end & 1) == 0 &&
        complete &&
        abs(format) == 2 &&
        interior(xa, ya, za) &&
        interior(xb, yb, zb)
      ) {
        renderInterior16(
          out,
          start,
          end,
          x,
          y,
          z,
          ux,
          uy,
          uz,
          width,
          level,
          linear
        );
        continue;
      }
      if (
        max(xa, xb) < 0 ||
        min(xa, xb) > nx ||
        max(ya, yb) < 0 ||
        min(ya, yb) > ny ||
        max(za, zb) < 0 ||
        min(za, zb) > nz
      ) {
        black(out + 4 * start, end - start);
        continue;
      }
      if (linear) {
        for (let c = start; c < end; c += 2) {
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
        for (let c = start; c < end; c++) {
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
    }
    out += cols * 4;
  }
}
