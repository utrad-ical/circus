import * as mr from 'multi-integer-range';
import { Vector3 } from 'three';
import type Viewer from '../viewer/Viewer.ts';
import type ViewState from '../ViewState.ts';
import { convertSectionToIndex } from '../section-util.ts';
import imageRangeOfSection from '../util/imageRangeOfSection.ts';
import type { DrawResult } from './ImageSource.ts';
import MprImageSource from './MprImageSource.ts';
import type DicomVolumeLoader from './volume-loader/DicomVolumeLoader.ts';
import type { ProgressEventListener } from './volume-loader/DicomVolumeLoader.ts';
import type DicomVolume from '../../common/DicomVolume.ts';
import type MprImageSourceWithDicomVolume from './MprImageSourceWithDicomVolume.ts';
import { acquireVolume } from './wasm/client.ts';
import type { Selection } from './wasm/protocol.ts';

export interface RawVolumeMprImageSourceOptions {
  volumeLoader: DicomVolumeLoader;
  draftInterval?: number;
  onRenderError?: (error: Error) => void;
}

function openVolume(loader: DicomVolumeLoader) {
  const controller = loader.loadController;
  if (!controller)
    throw new TypeError(
      'The specified volumeLoader does not have loadController.'
    );
  let local: DicomVolume | undefined;
  const { send, release } = acquireVolume();
  let closed = false;
  let finished = false;
  controller.addEventListener(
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
      const insert = async (index: number, buffer: ArrayBuffer) => {
        await send({ type: 'slice', index, buffer });
      };
      const stream = loader.loadSlices?.(insert);
      if (stream) return stream;
      // Keep progressive previews for loaders shared with local consumers.
      // Queue indices so that only one copied slice is in flight at a time.
      const current = controller.getVolume();
      const queued = new Set<number>();
      let pending = Promise.resolve();
      const enqueue = (index: number) => {
        if (!current || queued.has(index)) return;
        queued.add(index);
        pending = pending.then(() => {
          if (!closed) return insert(index, current.getSingleImage(index));
        });
        // Propagate failures through loaded() after the local transfer settles.
        pending.catch(() => {});
      };
      const progress: ProgressEventListener = e => enqueue(e.detail.imageIndex);
      controller.addEventListener('progress', progress);
      try {
        controller.loadedImages().forEach(enqueue);
        local = await loader.loadVolume();
      } finally {
        controller.removeEventListener('progress', progress);
      }
      await pending;
      // Cache hits and non-progressive loaders may emit no progress events.
      for (let i = 0; !closed && i < local.getDimension()[2]; i++)
        if (!queued.has(i)) await insert(i, local.getSingleImage(i));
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
    get local() {
      return local;
    },
    get finished() {
      return finished;
    }
  };
}

const volumes = new WeakMap<DicomVolumeLoader, ReturnType<typeof openVolume>>();

/**
 * Views sharing a loader share a worker-side volume. The owner calls
 * loadController.abort() when evicting the loader, even after it has loaded.
 */
export default class RawVolumeMprImageSource
  extends MprImageSource
  implements MprImageSourceWithDicomVolume
{
  private readonly volume: ReturnType<typeof openVolume>;
  private readonly loader: DicomVolumeLoader;
  private disposed = false;
  protected readonly preferWebGl2: boolean = false;
  protected fallback?: string;

  private readonly draftInterval: number;
  private readonly onRenderError?: (error: Error) => void;

  constructor({
    volumeLoader,
    draftInterval = 300,
    onRenderError
  }: RawVolumeMprImageSourceOptions) {
    super();
    this.draftInterval = draftInterval;
    this.onRenderError = onRenderError;
    this.loader = volumeLoader;
    this.volume = volumes.get(volumeLoader) ?? openVolume(volumeLoader);
    volumes.set(volumeLoader, this.volume);
    this.loadSequence = this.volume.ready.then(async meta => {
      this.metadata = meta;
      if (draftInterval === 0) await this.volume.loaded;
    });
  }

  /** Streaming loaders keep their voxels in the worker only. */
  public getLoadedDicomVolume() {
    return this.volume.local;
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
        const { setPriority } = this.loader.loadController!;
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
          await new Promise(resolve => setTimeout(resolve, this.draftInterval));
          if (this.disposed || signal.aborted) return image;
          return render();
        }
      };
    };
    return render();
  }
}
