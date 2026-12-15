import type Volume from '../wasm/Volume.ts';
import type { RenderOptions } from '../wasm/Volume.ts';
import { compileShader, createProgram } from './webgl-util.ts';
import vertexSource from './glsl/mpr2.vert?raw';
import fragmentSource from './glsl/mpr2.frag?raw';

function check(gl: WebGL2RenderingContext) {
  if (gl.isContextLost()) throw new Error('WebGL 2 context lost.');
  const error = gl.getError();
  if (error !== gl.NO_ERROR)
    throw new Error(
      error === gl.OUT_OF_MEMORY
        ? 'WebGL 2 out of memory.'
        : 'WebGL 2 error 0x' + error.toString(16)
    );
}

function makeProgram(gl: WebGL2RenderingContext, unsigned: boolean) {
  const vertex = compileShader(gl, 'vertex', vertexSource);
  let fragment: WebGLShader | null = null;
  try {
    fragment = compileShader(
      gl,
      'fragment',
      unsigned
        ? fragmentSource.replace('isampler3D', 'usampler3D')
        : fragmentSource
    );
    const program = createProgram(gl, vertex, fragment);
    return {
      program,
      origin: gl.getUniformLocation(program, 'origin'),
      columnStep: gl.getUniformLocation(program, 'columnStep'),
      rowStep: gl.getUniformLocation(program, 'rowStep'),
      windowWidthLevel: gl.getUniformLocation(program, 'windowWidthLevel'),
      linear: gl.getUniformLocation(program, 'linear')
    };
  } finally {
    gl.deleteShader(fragment);
    gl.deleteShader(vertex);
  }
}

function pixelFormat(gl: WebGL2RenderingContext, pixels: Volume['pixels']) {
  if (pixels instanceof Int16Array)
    return { format: gl.R16I, type: gl.SHORT, unsigned: false };
  if (pixels instanceof Uint16Array)
    return { format: gl.R16UI, type: gl.UNSIGNED_SHORT, unsigned: true };
  if (pixels instanceof Int8Array)
    return { format: gl.R8I, type: gl.BYTE, unsigned: false };
  return { format: gl.R8UI, type: gl.UNSIGNED_BYTE, unsigned: true };
}

// The MPR worker executes one request at a time. Only the volume texture
// is private to a series; all views share the same context and programs.
function createDevice() {
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false
  });
  if (!gl) throw new Error('WebGL 2 unavailable in MPR worker.');
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return {
    canvas,
    gl,
    limit: gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) as number,
    programs: new Map<boolean, ReturnType<typeof makeProgram>>()
  };
}

let device: ReturnType<typeof createDevice> | undefined;

export default class WebGl2Mpr {
  private readonly device = (device ??= createDevice());
  private readonly shader: ReturnType<typeof makeProgram>;
  private readonly texture: WebGLTexture;

  constructor(volume: Volume) {
    const { gl, limit, programs } = this.device;
    check(gl);
    const [w, h, d] = volume.getDimension();
    if (Math.max(w, h, d) > limit)
      throw new Error('Volume exceeds MAX_3D_TEXTURE_SIZE (' + limit + ').');

    const pixels = volume.pixels;
    const { format, type, unsigned } = pixelFormat(gl, pixels);
    this.shader = programs.get(unsigned) ?? makeProgram(gl, unsigned);
    programs.set(unsigned, this.shader);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Could not create MPR texture.');
    this.texture = texture;
    try {
      gl.bindTexture(gl.TEXTURE_3D, texture);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texStorage3D(gl.TEXTURE_3D, 1, format, w, h, d);
      check(gl);
      // Upload directly from Wasm memory in bounded batches.
      const batch = Math.max(
        1,
        Math.floor((16 * 1024 * 1024) / (w * h * pixels.BYTES_PER_ELEMENT))
      );
      for (let z = 0; z < d; z += batch) {
        const end = Math.min(z + batch, d);
        gl.texSubImage3D(
          gl.TEXTURE_3D,
          0,
          0,
          0,
          z,
          w,
          h,
          end - z,
          gl.RED_INTEGER,
          type,
          pixels.subarray(z * w * h, end * w * h)
        );
      }
      check(gl);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  dispose() {
    this.device.gl.deleteTexture(this.texture);
  }

  render({ section, resolution, window, linear }: RenderOptions) {
    const { gl, canvas } = this.device;
    const [width, height] = resolution;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw new Error('WebGL 2 drawing buffer unavailable.');
    const { origin, xAxis, yAxis } = section;
    const shader = this.shader;
    gl.viewport(0, 0, width, height);
    gl.useProgram(shader.program);
    gl.bindTexture(gl.TEXTURE_3D, this.texture);
    gl.uniform3fv(shader.origin, origin);
    gl.uniform3fv(
      shader.columnStep,
      xAxis.map(v => v / width)
    );
    gl.uniform3fv(
      shader.rowStep,
      yAxis.map(v => v / height)
    );
    gl.uniform2f(shader.windowWidthLevel, window.width, window.level);
    gl.uniform1i(shader.linear, Number(linear));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    check(gl);
    return pixels.buffer;
  }
}
