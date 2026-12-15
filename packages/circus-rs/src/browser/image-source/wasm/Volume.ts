import type {
  Section,
  Vector2D,
  Vector3D
} from '../../../common/geometry/index.ts';
import type { ViewWindow } from '../../../common/ViewWindow.ts';
import type { DicomVolumeMetadata } from '../volume-loader/DicomVolumeLoader.ts';

export interface RenderOptions {
  // Index coordinates, relative to the corner of voxel (0, 0, 0).
  section: Section;
  resolution: Vector2D;
  window: ViewWindow;
  linear: boolean;
}

interface Kernel {
  memory: WebAssembly.Memory;
  configure(
    data: number,
    table: number,
    x: number,
    y: number,
    z: number,
    type: number
  ): void;
  render(out: number, cols: number, rows: number, ...args: number[]): void;
  finish(): void;
}

const formats = {
  int8: Int8Array,
  uint8: Uint8Array,
  int16: Int16Array,
  uint16: Uint16Array
};
const pageSize = 65536;

export default class Volume {
  private readonly kernel: Kernel;
  private readonly data: number;
  private readonly table: number;
  private readonly out: number;
  private readonly sliceBytes: number;
  private readonly arrayType: (typeof formats)[keyof typeof formats];
  private readonly size: Vector3D;
  private readonly spacing: Vector3D;
  private remaining: number;

  constructor(module: WebAssembly.Module, metadata: DicomVolumeMetadata) {
    const { pixelFormat, voxelCount, voxelSize } = metadata;
    if (
      !(
        pixelFormat === 'int16' ||
        pixelFormat === 'uint16' ||
        pixelFormat === 'int8' ||
        pixelFormat === 'uint8'
      )
    ) {
      throw new Error('Unsupported MPR pixel format.');
    }
    const [x, y, z] = voxelCount;
    if (
      voxelCount.length !== 3 ||
      !voxelCount.every(n => Number.isSafeInteger(n) && n > 0) ||
      // Linear indices are signed i32 in the kernel.
      x * y * z >= 2 ** 31
    )
      throw new RangeError('Invalid volume size.');
    this.size = voxelCount;
    this.spacing = voxelSize;
    this.remaining = z;
    this.arrayType = formats[pixelFormat];
    const bytes = this.arrayType.BYTES_PER_ELEMENT;
    this.sliceBytes = x * y * bytes;
    this.kernel = new WebAssembly.Instance(module).exports as unknown as Kernel;
    // Reserve the module's initial pages for AssemblyScript. Keep input
    // offsets stable when memory grows to accommodate a larger viewport.
    this.table = this.kernel.memory.buffer.byteLength;
    this.data = this.table + pageSize + Math.ceil(z / 8) * 8;
    this.out = this.data + this.sliceBytes * z;
    if (this.out >= 2 ** 32)
      throw new RangeError('Volume exceeds Wasm memory.');
    this.reserve(this.out);
    this.kernel.configure(
      this.data,
      this.table,
      x,
      y,
      z,
      pixelFormat.startsWith('u') ? bytes : -bytes
    );
  }

  private reserve(end: number) {
    const memory = this.kernel.memory;
    const additional = end - memory.buffer.byteLength;
    if (additional > 0) memory.grow(Math.ceil(additional / pageSize));
  }

  insert(index: number, buffer: ArrayBuffer) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.size[2] ||
      buffer.byteLength !== this.sliceBytes
    )
      throw new RangeError('Invalid MPR slice.');
    const memory = this.kernel.memory.buffer;
    new Uint8Array(
      memory,
      this.data + this.sliceBytes * index,
      this.sliceBytes
    ).set(new Uint8Array(buffer));
    const loaded = new Uint8Array(memory, this.table + pageSize, this.size[2]);
    if (!loaded[index]) {
      loaded[index] = 1;
      if (--this.remaining === 0) this.kernel.finish();
    }
  }

  // Also provides the read-only volume interface used by Wand.
  getDimension() {
    return this.size;
  }
  getVoxelSize() {
    return this.spacing;
  }
  getPixelAt(x: number, y: number, z: number) {
    const [w, h] = this.size;
    return this.pixels[x + w * (y + h * z)];
  }

  get complete() {
    return this.remaining === 0;
  }

  private view?: Int16Array | Uint16Array | Int8Array | Uint8Array;
  get pixels() {
    if (!this.view || this.view.buffer !== this.kernel.memory.buffer)
      this.view = new this.arrayType(
        this.kernel.memory.buffer,
        this.data,
        (this.out - this.data) / this.arrayType.BYTES_PER_ELEMENT
      );
    return this.view;
  }

  render({ section, resolution, window, linear }: RenderOptions) {
    const [cols, rows] = resolution;
    const { origin, xAxis, yAxis } = section;
    const bytes = cols * rows * 4;
    // The kernel uses one spare output pixel for SIMD, then per-column
    // offsets (i32), weights and up to four intermediate rows (f64).
    const end = this.out + bytes + 4 + (cols + 1) * (4 + 5 * 8);
    if (
      resolution.length !== 2 ||
      !resolution.every(n => Number.isSafeInteger(n) && n > 0) ||
      end > 2 ** 32
    )
      throw new RangeError('Invalid MPR resolution.');
    this.reserve(end);
    this.kernel.render(
      this.out,
      cols,
      rows,
      ...origin,
      ...xAxis.map(x => x / cols),
      ...yAxis.map(y => y / rows),
      window.width,
      window.level,
      Number(linear)
    );
    // Wasm memory itself cannot be transferred to the viewer.
    return this.kernel.memory.buffer.slice(this.out, this.out + bytes);
  }
}
