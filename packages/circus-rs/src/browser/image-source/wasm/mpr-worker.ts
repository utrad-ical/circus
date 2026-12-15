import { Vector3 } from 'three';
import fuzzySelect from '../../util/fuzzySelect.ts';
import Volume from './Volume.ts';
import WebGl2Mpr from '../gl/WebGl2Mpr.ts';
import type { Request, Response, Selection } from './protocol.ts';
import wasm from './mpr.base64?raw';

const kernel = new WebAssembly.Module(
  Uint8Array.from(atob(wasm), c => c.charCodeAt(0))
);
interface Entry {
  volume: Volume;
  gpu?: WebGl2Mpr;
  fallbackReason?: string;
}
const volumes = new Map<number, Entry>();

// Return just the selected scan lines, never the source or the editable mask.
function select(volume: Volume, options: Selection) {
  const { start, baseValue, target, threshold, maxDistance } = options;
  const lines: number[] = [];
  fuzzySelect(
    target,
    volume,
    new Vector3(...start),
    baseValue === 'clickPoint' ? volume.getPixelAt(...start) : baseValue,
    threshold,
    maxDistance,
    (a, b) => lines.push(a.x, b.x, a.y, a.z)
  );
  return new Uint32Array(lines).buffer;
}

function execute(request: Request, response: Response) {
  const key = request.volume;
  if (request.type === 'open') {
    volumes.set(key, { volume: new Volume(kernel, request.metadata) });
    return;
  }
  const entry = volumes.get(key);
  if (!entry) throw new Error('MPR volume is unavailable.');
  const { volume } = entry;
  switch (request.type) {
    case 'close':
      entry.gpu?.dispose();
      volumes.delete(key);
      return;
    case 'slice':
      volume.insert(request.index, request.buffer);
      // A replacement slice invalidates a previously completed texture.
      entry.gpu?.dispose();
      entry.gpu = undefined;
      return;
    case 'select':
      response.buffer = select(volume, request.options);
      return;
    case 'render':
      // Wasm knows which slices are available during progressive loading.
      if (!request.webgl2 || !volume.complete) {
        response.buffer = volume.render(request.options);
        return;
      }
      if (!entry.fallbackReason) {
        try {
          entry.gpu ??= new WebGl2Mpr(volume);
          response.buffer = entry.gpu.render(request.options);
          return;
        } catch (error) {
          entry.gpu?.dispose();
          entry.gpu = undefined;
          entry.fallbackReason = String(error);
        }
      }
      response.fallbackReason = entry.fallbackReason;
      response.buffer = volume.render(request.options);
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  const response: Response = { id: data.id };
  try {
    execute(data, response);
  } catch (err) {
    response.error = err instanceof Error ? err.message : String(err);
  }
  self.postMessage(response, {
    transfer: response.buffer ? [response.buffer] : []
  });
};
