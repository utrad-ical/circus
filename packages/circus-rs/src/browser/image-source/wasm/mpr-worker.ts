import { Vector3 } from 'three';
import fuzzySelect from '../../util/fuzzySelect.ts';
import Volume from './Volume.ts';
import type { Request, Response, Selection } from './protocol.ts';
import wasm from './mpr.base64?raw';

const kernel = new WebAssembly.Module(
  Uint8Array.from(atob(wasm), c => c.charCodeAt(0))
);
const volumes = new Map<number, Volume>();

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

function execute(request: Request) {
  const key = request.volume;
  if (request.type === 'open') {
    volumes.set(key, new Volume(kernel, request.metadata));
    return;
  }
  if (request.type === 'close') {
    volumes.delete(key);
    return;
  }
  const volume = volumes.get(key);
  if (!volume) throw new Error('MPR volume is unavailable.');
  switch (request.type) {
    case 'slice':
      volume.insert(request.index, request.buffer);
      return;
    case 'render':
      return volume.render(request.options);
    case 'select':
      return select(volume, request.options);
  }
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  const response: Response = { id: data.id };
  try {
    response.buffer = execute(data);
  } catch (err) {
    response.error = err instanceof Error ? err.message : String(err);
  }
  self.postMessage(response, {
    transfer: response.buffer ? [response.buffer] : []
  });
};
