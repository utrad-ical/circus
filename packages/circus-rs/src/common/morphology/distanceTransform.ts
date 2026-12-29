const INF = 1e20;

const borderImage: (
  array: Uint8Array,
  width: number,
  height: number,
  structure?: { dy: number[]; dx: number[] },
  background?: number,
  foreground?: number
) => Float32Array = (
  array,
  width,
  height,
  structure = {
    dy: [-1, 0, 0, 1],
    dx: [0, -1, 1, 0]
  },
  background = INF,
  foreground = 0
) => {
  const { dx, dy } = structure;
  const border = new Float32Array(width * height).fill(background);

  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const pos = i + j * width;
      if (array[pos]) {
        let flag = false;
        for (
          let structure_pos = 0;
          structure_pos < dx.length;
          structure_pos++
        ) {
          if (
            i + dx[structure_pos] < 0 ||
            j + dy[structure_pos] < 0 ||
            width <= i + dx[structure_pos] ||
            height <= j + dy[structure_pos]
          ) {
            flag = true;
            break;
          }
          const tmp_pos =
            i + dx[structure_pos] + (j + dy[structure_pos]) * width;
          if (array[tmp_pos] === 0) {
            flag = true;
            break;
          }
        }
        if (flag) border[pos] = foreground;
      }
    }
  }

  return border;
};

// Felzenszwalb and Huttenlocher, Distance Transforms of Sampled Functions,
// Algorithm 1. https://cs.brown.edu/people/pfelzens/papers/dt-final.pdf#page=6
const edt = (data: Float32Array, width: number, height: number) => {
  const size = Math.max(width, height);
  const samples = new Float32Array(size);
  const candidates = new Uint16Array(size);
  const boundaries = new Uint32Array(size + 1);

  const transformLine = (start: number, stride: number, length: number) => {
    let count = 0;
    for (let q = 0; q < length; q++) {
      const value = data[start + q * stride];
      if (value >= INF) continue;
      samples[q] = value;
      let first = 0;
      while (count > 0) {
        const p = candidates[count - 1];
        const gap = q - p;
        // First integer position where q is at least as good as p.
        first = Math.ceil((value - samples[p] + gap * (q + p)) / (2 * gap));
        if (first > boundaries[count - 1]) break;
        count--;
      }
      if (first >= length) continue;
      candidates[count] = q;
      boundaries[count] = count === 0 ? 0 : first;
      count++;
    }
    if (!count) return;

    boundaries[count] = length;
    for (let k = 0; k < count; k++) {
      const j = candidates[k];
      for (let i = boundaries[k]; i < boundaries[k + 1]; i++) {
        data[start + i * stride] = samples[j] + (i - j) ** 2;
      }
    }
  };

  for (let x = 0; x < width; x++) transformLine(x, width, height);
  for (let y = 0; y < height; y++) transformLine(y * width, 1, width);
};

const distanceTransform: (
  array: Uint8Array,
  width: number,
  height: number
) => Float32Array = (array, width, height) => {
  const output = borderImage(array, width, height);

  edt(output, width, height);
  for (let i = 0; i < width * height; i++) {
    output[i] = output[i] ** 0.5;
    if (array[i] !== 0) output[i] *= -1;
  }

  return output;
};
export default distanceTransform;
