import {
  normalVector,
  type Box,
  type Section,
  type Vector3D
} from '../../common/geometry/index.ts';
import RawData from '../../common/RawData.ts';

// One 32-bit word per X row, most significant bit first, as in binary RawData.
const side = 32;
const full = new Uint32Array(side * side).fill(0xffffffff);
const base = (v: number) => Math.floor(v / side) * side;
const row = (y: number, z: number) => (z & 31) * side + (y & 31);

type Block = {
  x: number;
  y: number;
  z: number;
  words: Uint32Array;
  box: Box | null;
  count: number;
};

type Row = Map<number, Block>;
type Layer = Map<number, Row>;

// Group consecutive screen pixels by block. Match the oblique scan's
// repeated additions exactly, including for reversed and fractional steps.
function axisSpans(origin: number, step: number, length: number, bits = false) {
  const spans: { key: number; start: number; end: number }[] = [];
  const offsets = new Uint32Array(length);
  let u = origin;
  for (let i = 0; i < length;) {
    const key = base(u);
    const start = i;
    do {
      const local = Math.floor(u) & 31;
      offsets[i++] = bits ? 0x80000000 >>> local : local;
      u += step;
    } while (i < length && u >= key && u < key + side);
    spans.push({ key, start, end: i });
  }
  return { spans, offsets };
}

// Underestimate the distance to the next block boundary. The extra
// allowance bounds rounding in each repeated addition, even at high zoom.
function stepsInside(p: number, key: number, step: number) {
  if (!step) return Infinity;
  const distance = step > 0 ? key + side - p : p - key;
  const limit =
    Math.abs(step) + (Math.abs(key) + side + Math.abs(step)) * Number.EPSILON;
  return distance / limit;
}

// Scratch for one synchronous layer draw. Each entry addresses a bit in a 32³ block.
let offsets = new Uint16Array(0);
let spans = new Int32Array(0);
let currentScan: ObliqueScan | undefined;

// Cropping changes where floating point additions start. Flag rows with
// samples close enough to an integer that cropping could change Math.floor.
function boundaryRows(
  section: Section,
  width: number,
  height: number,
  margin: number
) {
  const skip = new Uint8Array(height);
  const fractions = new Float64Array(width);
  for (let d = 0; d < 3; d++) {
    const u = section.xAxis[d] / width,
      v = section.yAxis[d] / height;
    for (let i = 0; i < width; i++) fractions[i] = i * u - Math.floor(i * u);
    // A column fraction plus a row fraction can wrap to the next voxel.
    // Search the sorted column fractions once per row, not per pixel.
    fractions.sort();
    for (let j = 0; j < height; j++) {
      const start = section.origin[d] + j * v;
      const t = Math.ceil(start) - start;
      let lo = 0,
        hi = width;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (fractions[mid] < t - margin) lo = mid + 1;
        else hi = mid;
      }
      if (
        t + margin >= 1 ||
        (lo < width && fractions[lo] <= t + margin) ||
        fractions[width - 1] - 1 >= t - margin
      )
        skip[j] = 1;
    }
  }
  return skip;
}

export class ObliqueScan {
  private section: Section;
  readonly width: number;
  readonly groups = new Map<
    number,
    { bx: number; by: number; bz: number; last: number }
  >();
  private height: number;
  private skip?: Uint8Array;

  constructor(section: Section, width: number, height: number) {
    this.section = section;
    this.width = width;
    this.height = height;
  }

  prepare() {
    if (this.skip && currentScan === this) return this.skip;
    currentScan = this;
    this.groups.clear();
    const { width, height, section } = this;
    const size = width * height;

    const [ux, uy, uz] = section.xAxis.map(n => n / width);
    const [vx, vy, vz] = section.yAxis.map(n => n / height);
    let [ox, oy, oz] = section.origin;
    const scale = Math.max(
      1,
      ...[...section.origin, ...section.xAxis, ...section.yAxis].map(Math.abs)
    );
    const margin = scale * (width + height + 32) * Number.EPSILON * 8;
    // Pack three block indices into 51 bits. Fall back for extreme coordinates.
    const stride = 2 ** 17;
    if (
      3 * scale >= (side * stride) / 2 ||
      Math.abs(ux) + Math.abs(uy) + Math.abs(uz) > side / 8
    ) {
      this.skip = new Uint8Array(height).fill(1);
      return this.skip;
    }
    if (offsets.length < size) offsets = new Uint16Array(size);
    const capacity = 4 * height * (Math.ceil(width / 8) + 1);
    if (spans.length < capacity) spans = new Int32Array(capacity);
    const skip = boundaryRows(section, width, height, margin);
    this.skip = skip;
    let next = 0;
    for (let j = 0; j < height; j++, ox += vx, oy += vy, oz += vz) {
      // Bound scratch memory to about four bytes per screen pixel.
      // Reserve enough space for a worst-case row before linking its runs.
      if (next + 4 * width > capacity) skip[j] = 1;
      if (skip[j]) continue;
      let x = ox,
        y = oy,
        z = oz;

      for (let i = 0; i < width;) {
        const bx = base(x),
          by = base(y),
          bz = base(z);
        const length = Math.min(
          stepsInside(x, bx, ux),
          stepsInside(y, by, uy),
          stepsInside(z, bz, uz)
        );
        const end = Math.min(width, i + Math.max(1, Math.ceil(length)));
        const key = ((bz / side) * stride + by / side) * stride + bx / side;
        let group = this.groups.get(key);
        if (!group) {
          group = { bx, by, bz, last: -1 };
          this.groups.set(key, group);
        }
        // Link all screen runs in one block, in reverse scanline order.
        spans[next] = j;
        spans[next + 1] = i;
        spans[next + 2] = end;
        spans[next + 3] = group.last;
        group.last = next;
        next += 4;
        for (; i < end; i++) {
          const ix = Math.floor(x),
            iy = Math.floor(y),
            iz = Math.floor(z);
          offsets[j * width + i] = (row(iy, iz) << 5) | (ix & 31);
          x += ux;
          y += uy;
          z += uz;
        }
      }
    }
    return skip;
  }
}

function summarize(block: Block) {
  const { x, y, z, words } = block;
  let count = 0;
  let xs = 0,
    ys = 0,
    zs = 0;
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    if (!word) continue;
    xs |= word;
    ys |= 0x80000000 >>> (i & 31);
    zs |= 0x80000000 >>> (i >>> 5);
    // Count the set bits in parallel, first in pairs, then nibbles and bytes.
    word -= (word >>> 1) & 0x55555555;
    word = (word & 0x33333333) + ((word >>> 2) & 0x33333333);
    count += (((word + (word >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }
  block.count = count;
  if (!count) return;
  if (count === side ** 3) block.words = full;
  const span = (bits: number) =>
    Math.clz32(bits & -bits) - Math.clz32(bits) + 1;
  block.box = {
    origin: [x + Math.clz32(xs), y + Math.clz32(ys), z + Math.clz32(zs)],
    size: [span(xs), span(ys), span(zs)]
  };
}

// RawData has no padding between rows or slices. A word can span five bytes.
function readBits(bytes: Uint8Array, bit: number, length: number) {
  const i = bit >>> 3;
  const shift = bit & 7;
  // Missing tail bytes contribute zero through the bitwise operators.
  const word =
    (bytes[i] << 24) |
    (bytes[i + 1] << 16) |
    (bytes[i + 2] << 8) |
    bytes[i + 3];
  const aligned = shift
    ? (word << shift) | (bytes[i + 4] >>> (8 - shift))
    : word;
  return aligned & (-1 << (32 - length));
}

function putBits(bytes: Uint8Array, bit: number, bits: number) {
  const i = bit >>> 3;
  const shift = bit & 7;
  const word = bits >>> shift;
  // The final word can contain fewer than four bytes.
  bytes[i] |= word >>> 24;
  if (i + 1 < bytes.length) bytes[i + 1] |= word >>> 16;
  if (i + 2 < bytes.length) bytes[i + 2] |= word >>> 8;
  if (i + 3 < bytes.length) bytes[i + 3] |= word;
  if (shift && i + 4 < bytes.length) bytes[i + 4] |= bits << (8 - shift);
}

/** Sparse, copy-on-write mask in source voxel coordinates. */
export default class VoxelMaskData {
  private layers = new Map<number, Layer>();
  // Only maps and blocks created since the last snapshot can be changed in place.
  private owned = new WeakSet<object>();
  private dirty = new Set<Block>();
  private bounds: Box | null = null;
  private count = 0;

  // Allocate one token per observed mask state, never one per painted voxel.
  private token?: object;
  get version(): object {
    return (this.token ??= {});
  }

  clone(): VoxelMaskData {
    this.finish();
    const other = new VoxelMaskData();
    other.token = this.version;
    other.layers = this.layers;
    other.bounds = this.bounds;
    other.count = this.count;
    this.owned = new WeakSet();
    return other;
  }

  private blockAt(x: number, y: number, z: number) {
    return this.layers.get(z)?.get(y)?.get(x);
  }

  getPixelAt(x: number, y: number, z: number): number {
    const block = this.blockAt(base(x), base(y), base(z));
    return block ? (block.words[row(y, z)] >>> (31 - (x & 31))) & 1 : 0;
  }

  // Copy only the maps along a changed path and the affected 4 KiB block.
  private writableBlock(x: number, y: number, z: number, previous?: Block) {
    if (previous && this.owned.has(previous) && previous.words !== full)
      return previous;
    if (!this.owned.has(this.layers)) {
      this.layers = new Map(this.layers);
      this.owned.add(this.layers);
    }
    let layer = this.layers.get(z);
    if (!layer || !this.owned.has(layer)) {
      layer = new Map(layer);
      this.layers.set(z, layer);
      this.owned.add(layer);
    }
    let blocks = layer.get(y);
    if (!blocks || !this.owned.has(blocks)) {
      blocks = new Map(blocks);
      layer.set(y, blocks);
      this.owned.add(blocks);
    }
    const words = previous
      ? previous.words.slice()
      : new Uint32Array(side * side);
    const block: Block = {
      x,
      y,
      z,
      words,
      box: null,
      count: previous?.count ?? 0
    };
    blocks.set(x, block);
    this.owned.add(block);
    return block;
  }

  private writeBits(
    x: number,
    y: number,
    z: number,
    mask: number,
    value: number
  ) {
    const bx = base(x),
      by = base(y),
      bz = base(z);
    const previous = this.blockAt(bx, by, bz);
    const index = row(y, z);
    const word = previous?.words[index] ?? 0;
    const next = (value ? word | mask : word & ~mask) >>> 0;
    if (next === word) return;
    const block = this.writableBlock(bx, by, bz, previous);
    this.token = undefined;
    block.words[index] = next;
    this.dirty.add(block);
  }

  writePixelAt(value: number, x: number, y: number, z: number) {
    this.writeBits(x, y, z, 0x80000000 >>> (x & 31), value);
  }

  writeSpan(value: number, start: number, end: number, y: number, z: number) {
    for (let x = start; x <= end;) {
      const length = Math.min(end - x + 1, side - (x & 31));
      this.writeBits(x, y, z, (-1 << (side - length)) >>> (x & 31), value);
      x += length;
    }
  }

  private *blocks() {
    for (const layer of this.layers.values())
      for (const blocks of layer.values()) yield* blocks.values();
  }

  finish() {
    if (!this.dirty.size) return;
    for (const block of this.dirty) {
      this.count -= block.count;
      summarize(block);
      this.count += block.count;
      if (!block.count) {
        const layer = this.layers.get(block.z)!;
        const blocks = layer.get(block.y)!;
        blocks.delete(block.x);
        if (!blocks.size) layer.delete(block.y);
        if (!layer.size) this.layers.delete(block.z);
      }
    }
    // A stroke used conservative block bounds until this point.
    this.token = undefined;
    this.dirty.clear();
    this.bounds = this.computeBounds();
  }

  getVoxelCount() {
    this.finish();
    return this.count;
  }

  private computeBounds(): Box | null {
    if (!this.count) return null;
    const min: Vector3D = [Infinity, Infinity, Infinity];
    const max: Vector3D = [-Infinity, -Infinity, -Infinity];
    for (const block of this.blocks()) {
      const { origin, size } = block.box!;
      for (let d = 0; d < 3; d++) {
        min[d] = Math.min(min[d], origin[d]);
        max[d] = Math.max(max[d], origin[d] + size[d]);
      }
    }
    return {
      origin: min,
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
    };
  }

  getBoundingBox(): Box | null {
    this.finish();
    return (
      this.bounds && {
        origin: [...this.bounds.origin],
        size: [...this.bounds.size]
      }
    );
  }

  // During a stroke, include dirty blocks without rescanning their contents.
  drawingBounds(): Box | null {
    if (!this.dirty.size) return this.bounds;
    const [x, y, z] = this.bounds?.origin ?? [Infinity, Infinity, Infinity];
    const [w, h, d] = this.bounds?.size ?? [0, 0, 0];
    let x0 = x,
      y0 = y,
      z0 = z;
    let x1 = this.bounds ? x + w : -Infinity;
    let y1 = this.bounds ? y + h : -Infinity;
    let z1 = this.bounds ? z + d : -Infinity;
    for (const block of this.dirty) {
      x0 = Math.min(x0, block.x);
      y0 = Math.min(y0, block.y);
      z0 = Math.min(z0, block.z);
      x1 = Math.max(x1, block.x + side);
      y1 = Math.max(y1, block.y + side);
      z1 = Math.max(z1, block.z + side);
    }
    return { origin: [x0, y0, z0], size: [x1 - x0, y1 - y0, z1 - z0] };
  }

  // A zoomed view can lie entirely in a hole in the mask's overall bounds.
  mayIntersect(section: Section, width: number, height: number): boolean {
    const { origin, xAxis, yAxis } = section;
    const lo = [],
      hi = [];
    const normal = normalVector(section).toArray();
    let tolerance = 0;
    for (let d = 0; d < 3; d++) {
      const o = origin[d],
        u = xAxis[d],
        v = yAxis[d];
      // Allow for accumulated rounding in the scan's repeated additions.
      const margin =
        (Math.abs(o) + Math.abs(u) + Math.abs(v)) *
        (width + height + 16) *
        Number.EPSILON;
      tolerance += margin;
      lo.push(o + Math.min(0, u) + Math.min(0, v) - margin);
      hi.push(o + Math.max(0, u) + Math.max(0, v) + margin);
    }
    for (const [z, layer] of this.layers) {
      if (z > hi[2] || z + side <= lo[2]) continue;
      for (const [y, blocks] of layer) {
        if (y > hi[1] || y + side <= lo[1]) continue;
        candidates: for (const [x, block] of blocks) {
          if (x > hi[0] || x + side <= lo[0]) continue;
          if (!block.box || this.dirty.has(block)) return true;
          const { origin: p, size } = block.box;
          // Project the overlap onto the plane normal. Reject only if
          // the entire interval is on one side of the slice.
          let near = 0,
            far = 0;
          for (let d = 0; d < 3; d++) {
            const low = Math.max(p[d], lo[d]);
            const high = Math.min(p[d] + size[d], hi[d]);
            if (low > high) continue candidates;
            const a = (low - origin[d]) * normal[d];
            const b = (high - origin[d]) * normal[d];
            near += Math.min(a, b);
            far += Math.max(a, b);
          }
          if (near <= tolerance && far >= -tolerance) return true;
        }
      }
    }
    return false;
  }

  // In standard views, a pair of screen spans maps to one block.
  private scanOrthogonal(
    section: Section,
    width: number,
    height: number,
    out: Uint32Array,
    color: number,
    fixed: 0 | 1 | 2
  ) {
    const { origin, xAxis, yAxis } = section;
    const sagittal = fixed === 0;
    const h = sagittal ? 1 : 0;
    const v = fixed === 2 ? 1 : 2;
    const cols = axisSpans(origin[h], xAxis[h] / width, width, !sagittal);
    const rows = axisSpans(origin[v], yAxis[v] / height, height);
    const key = base(origin[fixed]);
    const local = Math.floor(origin[fixed]) & 31;
    const bit = 0x80000000 >>> local;
    out.fill(0, 0, width * height);
    for (const y of rows.spans) {
      for (const x of cols.spans) {
        const block = sagittal
          ? this.blockAt(key, x.key, y.key)
          : fixed === 1
            ? this.blockAt(x.key, key, y.key)
            : this.blockAt(x.key, y.key, key);
        if (!block) continue;
        const { words } = block;
        for (let j = y.start; j < y.end; j++) {
          const offset = rows.offsets[j];
          const start = j * width;
          if (words === full) {
            out.fill(color, start + x.start, start + x.end);
          } else if (sagittal) {
            const index = offset * side;
            for (let i = x.start; i < x.end; i++)
              out[start + i] = words[index + cols.offsets[i]] & bit ? color : 0;
          } else {
            // Axial and coronal spans each sample a single packed X row.
            const word =
              words[fixed === 2 ? row(offset, local) : row(local, offset)];
            if (!word) continue;
            if (word === 0xffffffff)
              out.fill(color, start + x.start, start + x.end);
            else
              for (let i = x.start; i < x.end; i++)
                out[start + i] = word & cols.offsets[i] ? color : 0;
          }
        }
      }
    }
  }

  private scanBlocks(
    shared: ObliqueScan,
    left: number,
    top: number,
    width: number,
    height: number,
    out: Uint32Array,
    color: number
  ) {
    const table = offsets,
      runs = spans;
    for (const { bx, by, bz, last } of shared.groups.values()) {
      const words = this.blockAt(bx, by, bz)?.words;
      if (!words) continue;
      for (let k = last; k >= 0; k = runs[k + 3]) {
        const y = runs[k];
        if (y < top) break;
        if (y >= top + height) continue;
        const from = Math.max(left, runs[k + 1]),
          end = Math.min(left + width, runs[k + 2]);
        if (from >= end) continue;
        const start = (y - top) * width - left;
        const src = y * shared.width;
        if (words === full) out.fill(color, start + from, start + end);
        else
          for (let i = from; i < end; i++) {
            const bit = table[src + i];
            // Bits are MSB first. Extend the selected bit to a color mask.
            out[start + i] = ((words[bit >>> 5] << (bit & 31)) >> 31) & color;
          }
      }
    }
  }

  // Keep the nearest-neighbor sampling convention of RawData.scanObliqueSection.
  scanSection(
    section: Section,
    width: number,
    height: number,
    out: Uint32Array,
    color: number,
    shared?: ObliqueScan,
    left = 0,
    top = 0
  ) {
    // Even a tiny tilt can move a sample across a voxel boundary.
    const { xAxis: u, yAxis: v } = section;
    if (u[2] === 0 && v[0] === 0) {
      if (u[1] === 0 && (v[1] === 0 || v[2] === 0))
        return this.scanOrthogonal(
          section,
          width,
          height,
          out,
          color,
          v[1] === 0 ? 1 : 2
        );
      if (u[0] === 0 && v[1] === 0)
        return this.scanOrthogonal(section, width, height, out, color, 0);
    }
    const [ux, uy, uz] = section.xAxis.map(n => n / width);
    const [vx, vy, vz] = section.yAxis.map(n => n / height);
    let [ox, oy, oz] = section.origin;
    const skip = shared?.prepare();
    out.fill(0, 0, width * height);
    if (shared) this.scanBlocks(shared, left, top, width, height, out, color);
    for (let j = 0; j < height; j++, ox += vx, oy += vy, oz += vz) {
      if (skip && !skip[top + j]) continue;
      let x = ox,
        y = oy,
        z = oz;
      const stop = (j + 1) * width;
      for (let pos = j * width; pos < stop;) {
        const bx = base(x),
          by = base(y),
          bz = base(z);
        const words = this.blockAt(bx, by, bz)?.words;
        const length = Math.min(
          stepsInside(x, bx, ux),
          stepsInside(y, by, uy),
          stepsInside(z, bz, uz)
        );
        const end = Math.min(stop, pos + Math.max(1, Math.ceil(length)));
        if (!words || words === full) {
          if (words) out.fill(color, pos, end);
          if (end === stop) break;
          // Jumping by n * step would change later samples at voxel boundaries.
          for (; pos < end; pos++) {
            x += ux;
            y += uy;
            z += uz;
          }
        } else {
          for (; pos < end; pos++) {
            out[pos] =
              words[row(Math.floor(y), Math.floor(z))] &
              (0x80000000 >>> (Math.floor(x) & 31))
                ? color
                : 0;
            x += ux;
            y += uy;
            z += uz;
          }
        }
      }
    }
  }

  static fromRawData(volume: RawData, origin: Vector3D) {
    if (volume.getPixelFormat() !== 'binary')
      throw new TypeError('Expected a binary volume.');
    const result = new VoxelMaskData();
    const [ox, oy, oz] = origin;
    const [nx, ny, nz] = volume.getDimension();
    if (
      !origin.every(Number.isSafeInteger) ||
      ![ox + nx, oy + ny, oz + nz].every(Number.isSafeInteger)
    )
      throw new RangeError('Invalid voxel mask bounds.');
    const bytes = new Uint8Array(volume.data);
    let bit = 0;
    for (let z = oz; z < oz + nz; z++) {
      for (let y = oy; y < oy + ny; y++) {
        for (let x = ox; x < ox + nx;) {
          const shift = x & 31;
          const length = Math.min(side - shift, ox + nx - x);
          const bits = readBits(bytes, bit, length) >>> shift;
          if (bits) result.writeBits(x, y, z, bits, 1);
          x += length;
          bit += length;
        }
      }
    }
    result.finish();
    return result;
  }

  toRawData() {
    const box = this.getBoundingBox();
    if (!box) return null;
    const { origin, size } = box;
    // Preserve the historical minimum XY footprint of small binary labels.
    if (size[0] * size[1] < 8) {
      size[0] = Math.max(3, size[0]);
      size[1] = Math.max(3, size[1]);
    }
    const volume = new RawData(size, 'binary');
    const bytes = new Uint8Array(volume.data);
    const [ox, oy, oz] = origin;
    for (const { x, y, z, words } of this.blocks()) {
      const skip = Math.max(0, ox - x);
      for (let i = 0; i < words.length; i++) {
        if (!words[i]) continue;
        const bit =
          x +
          skip -
          ox +
          size[0] * (y + (i & 31) - oy + size[1] * (z + (i >>> 5) - oz));
        putBits(bytes, bit, words[i] << skip);
      }
    }
    return { volume, origin };
  }
}
