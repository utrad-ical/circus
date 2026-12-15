import * as mr from 'multi-integer-range';
import { Vector3 } from 'three';
import type Viewer from '../viewer/Viewer.ts';
import type ViewState from '../ViewState.ts';
import { convertSectionToIndex } from '../section-util.ts';
import imageRangeOfSection from '../util/imageRangeOfSection.ts';
import type { DrawResult } from './ImageSource.ts';
import MprImageSource from './MprImageSource.ts';
import type RsProgressiveVolumeLoader from './volume-loader/RsProgressiveVolumeLoader.ts';
import { acquireVolume } from './wasm/client.ts';
import type { Selection } from './wasm/protocol.ts';

function openVolume(loader: RsProgressiveVolumeLoader) {
  const { send, release } = acquireVolume();
  let closed = false;
  let finished = false;
  loader.loadController.addEventListener(
    'abort',
    () => {
      closed = true;
      volumes.delete(loader);
      release();
    },
    { once: true }
  );

  const ready = loader.loadMeta().then(async metadata => {
    if (!closed) await send({ type: 'open', metadata });
    return metadata;
  });
  const loaded = ready
    .then(async () => {
      if (closed) return;
      await loader.loadSlices(async (index, buffer) => {
        await send({ type: 'slice', index, buffer });
      });
    })
    .finally(() => {
      finished = true;
    });
  // Callers observe transfer failures through loaded(), including on reuse.
  loaded.catch(() => {});
  return {
    send,
    ready,
    loaded,
    get finished() {
      return finished;
    }
  };
}

const volumes = new WeakMap<
  RsProgressiveVolumeLoader,
  ReturnType<typeof openVolume>
>();

/**
 * Views sharing a loader share a worker-side volume. The owner calls
 * loadController.abort() when evicting the loader, even after it has loaded.
 */
export default class WasmMprImageSource extends MprImageSource {
  private readonly volume: ReturnType<typeof openVolume>;
  private readonly loader: RsProgressiveVolumeLoader;
  private disposed = false;
  protected readonly preferWebGl2: boolean = false;
  protected fallback?: string;

  private readonly onRenderError?: (error: Error) => void;

  constructor({
    volumeLoader,
    onRenderError
  }: {
    volumeLoader: RsProgressiveVolumeLoader;
    onRenderError?: (error: Error) => void;
  }) {
    super();
    this.onRenderError = onRenderError;
    this.loader = volumeLoader;
    this.volume = volumes.get(volumeLoader) ?? openVolume(volumeLoader);
    volumes.set(volumeLoader, this.volume);
    this.loadSequence = this.volume.ready.then(meta => {
      this.metadata = meta;
    });
  }

  public loaded() {
    return this.volume.loaded;
  }

  public override dispose() {
    this.disposed = true;
  }

  public async select(options: Selection) {
    await this.loaded();
    return new Uint32Array(
      (await this.volume.send({ type: 'select', options })).buffer!
    );
  }

  public async draw(
    viewer: Viewer,
    state: ViewState,
    signal: AbortSignal
  ): Promise<DrawResult> {
    if (state.type !== 'mpr') throw new TypeError('Unsupported view state.');
    const meta = this.metadata!;
    if (!this.volume.finished) {
      const [min, max] = imageRangeOfSection(state.section, meta);
      if (min <= max) {
        const images = mr.normalize([[min, max]]);
        const priority = meta.voxelCount[2] / mr.length(images);
        const { setPriority } = this.loader.loadController;
        setPriority(images, priority);
        const nearby = mr.normalize([
          [Math.max(0, min - 5), Math.min(meta.voxelCount[2] - 1, max + 5)]
        ]);
        setPriority(mr.subtract(nearby, images), Math.max(0, priority - 1));
      }
    }

    const section = convertSectionToIndex(
      state.section,
      new Vector3(...meta.voxelSize)
    );
    const resolution = viewer.getResolution();
    if (!resolution[0] || !resolution[1]) return new ImageData(1, 1);
    const options = {
      section,
      resolution,
      window: state.window,
      linear: state.interpolationMode === 'trilinear'
    };
    const render = async (): Promise<DrawResult> => {
      const final = this.volume.finished;
      let image: ImageData;
      try {
        const { buffer: pixels, fallbackReason } = await this.volume.send({
          type: 'render',
          options,
          webgl2: this.preferWebGl2
        });
        this.fallback = fallbackReason;
        image = new ImageData(new Uint8ClampedArray(pixels!), ...resolution);
      } catch (err) {
        if (!this.disposed && !signal.aborted) {
          if (!this.onRenderError) throw err;
          this.onRenderError(
            err instanceof Error ? err : new Error(String(err))
          );
        }
        return new ImageData(...resolution);
      }
      if (final || this.disposed || signal.aborted) return image;
      return {
        draft: image,
        next: async () => {
          await new Promise(resolve => setTimeout(resolve, 200));
          if (this.disposed || signal.aborted) return image;
          return render();
        }
      };
    };
    return render();
  }
}

/** Use a single 3D texture once loading completes, retaining Wasm for fallback and Wand. */
export class WebGl2MprImageSource extends WasmMprImageSource {
  protected override readonly preferWebGl2 = true;

  get fallbackReason() {
    return this.fallback;
  }
}
