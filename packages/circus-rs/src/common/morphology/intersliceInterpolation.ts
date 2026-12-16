import distanceTransform from './distanceTransform.ts';

type Slice = {
  index: number;
  image: Uint8Array;
  dx: number;
  dy: number;
};

export default function intersliceInterpolation(
  array: Uint8Array,
  width: number,
  height: number,
  nSlices: number,
  mode: 'Single' | 'Multi'
): Uint8Array {
  const output = array.slice();
  const area = width * height;
  const slices: Slice[] = [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (let index = 0; index < nSlices; index++) {
    const image = array.subarray(index * area, (index + 1) * area);
    if (mode === 'Multi') {
      if (image.some(value => value > 0))
        slices.push({ index, image, dx: 0, dy: 0 });
      continue;
    }

    let count = 0,
      sumX = 0,
      sumY = 0;
    let x0 = width,
      y0 = height,
      x1 = 0,
      y1 = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!image[y * width + x]) continue;
        count++;
        sumX += x;
        sumY += y;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    if (!count) continue;
    const dx = sumX / count - width / 2;
    const dy = sumY / count - height / 2;
    slices.push({ index, image, dx, dy });

    // The union of the aligned masks can extend outside the original crop.
    left = Math.min(left, x0 - Math.round(dx));
    right = Math.max(right, x1 - Math.round(dx));
    top = Math.min(top, y0 - Math.round(dy));
    bottom = Math.max(bottom, y1 - Math.round(dy));
  }

  if (slices.length < 2) return output;
  if (mode === 'Multi') {
    left = top = 0;
    right = width - 1;
    bottom = height - 1;
  }
  const w = right - left + 1;
  const h = bottom - top + 1;

  function transform({ image, dx, dy }: Slice) {
    if (mode === 'Multi') return distanceTransform(image, width, height);
    const aligned = new Uint8Array(w * h);
    const ox = left + Math.round(dx);
    const oy = top + Math.round(dy);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (image[y * width + x]) aligned[(y - oy) * w + x - ox] = 1;
      }
    }
    return distanceTransform(aligned, w, h);
  }

  let first: Float32Array | undefined;
  for (let i = 1; i < slices.length; i++) {
    const a = slices[i - 1];
    const b = slices[i];
    const gap = b.index - a.index;
    if (gap === 1) {
      first = undefined;
      continue;
    }
    first ??= transform(a);
    const second = transform(b);
    for (let step = 1; step < gap; step++) {
      // Place the interpolated mask back in the input grid.
      const ox = left + Math.round(a.dx + ((b.dx - a.dx) * step) / gap);
      const oy = top + Math.round(a.dy + ((b.dy - a.dy) * step) / gap);
      const offset = (a.index + step) * area;
      for (let y = Math.max(0, oy); y < Math.min(height, oy + h); y++) {
        for (let x = Math.max(0, ox); x < Math.min(width, ox + w); x++) {
          const j = (y - oy) * w + x - ox;
          output[offset + y * width + x] =
            first[j] * (gap - step) + second[j] * step <= 0 ? 1 : 0;
        }
      }
    }
    first = second;
  }
  return output;
}
