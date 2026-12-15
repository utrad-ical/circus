import type RsHttpClient from '../../http-client/RsHttpClient.ts';
import type {
  VolumeLoadControllerEventMap,
  VolumeLoadController
} from './DicomVolumeLoader.ts';
import type DicomVolumeLoader from './DicomVolumeLoader.ts';
import DicomVolume from '../../../common/DicomVolume.ts';
import type { DicomVolumeMetadata } from './DicomVolumeLoader.ts';
import type PartialVolumeDescriptor from '../../../volume/PartialVolumeDescriptor.ts';
import {
  isValidPartialVolumeDescriptor,
  partialVolumeDescriptorToArray
} from '../../../volume/PartialVolumeDescriptor.ts';
import type VolumeCache from './cache/VolumeCache.ts';
import { nullVolumeCache } from './cache/VolumeCache.ts';
import type { EstimateWindowType } from './rs-loader-utils.ts';
import { createRequestParams } from './rs-loader-utils.ts';
import type {
  TransferConnection,
  TransferConnectionFactory
} from '../../ws/createTransferConnectionFactory.ts';
import * as mr from 'multi-integer-range';
import { type RangeInput, toRange } from '../../../common/rangeInput.ts';
import TypedEventTarget from '../../TypedEventTarget.ts';

interface RsProgressiveVolumeLoaderOptions {
  rsHttpClient: RsHttpClient;
  seriesUid: string;
  partialVolumeDescriptor?: PartialVolumeDescriptor;
  cache?: VolumeCache;
  /** Opt in to transferring MPR slices without allocating a local volume. */
  storage?: 'main' | 'worker';
  estimateWindowType?: EstimateWindowType;
  transferConnectionFactory: TransferConnectionFactory;
}

export default class RsProgressiveVolumeLoader implements DicomVolumeLoader {
  private rsHttpClient: RsHttpClient;
  private seriesUid: string;
  private partialVolumeDescriptor?: PartialVolumeDescriptor;
  private loadingMetaPromise: Promise<DicomVolumeMetadata> | undefined;
  private meta: DicomVolumeMetadata | undefined;
  private loadingVolumePromise: Promise<DicomVolume> | undefined;
  private cache: VolumeCache;
  private estimateWindowType: EstimateWindowType;

  private volume: DicomVolume | null = null;
  private transferConnectionFactory: TransferConnectionFactory;
  private transferConnection?: TransferConnection;
  private connected: Promise<void>;
  private resolveConnected?: (value: void | PromiseLike<void>) => void;

  private readonly storage: 'main' | 'worker';
  private streaming = false;
  private loadedIndices: Set<number> = new Set();

  public readonly loadController: VolumeLoadController;

  constructor({
    rsHttpClient,
    seriesUid,
    partialVolumeDescriptor,
    cache,
    storage = 'main',
    estimateWindowType = 'none',
    transferConnectionFactory
  }: RsProgressiveVolumeLoaderOptions) {
    if (!seriesUid) throw new Error('SeriesUid is required.');

    if (
      partialVolumeDescriptor &&
      !isValidPartialVolumeDescriptor(partialVolumeDescriptor)
    ) {
      throw new Error('Invalid partial volume descriptor specified.');
    }

    this.rsHttpClient = rsHttpClient;
    this.seriesUid = seriesUid;
    this.partialVolumeDescriptor = partialVolumeDescriptor;
    this.estimateWindowType = estimateWindowType;
    this.cache = cache || nullVolumeCache;
    this.storage = storage;
    this.transferConnectionFactory = transferConnectionFactory;
    this.connected = new Promise<void>(
      resolve => (this.resolveConnected = resolve)
    );

    this.loadController = this.createLoadController();
  }

  private createLoadController() {
    const emitter = new TypedEventTarget<VolumeLoadControllerEventMap>();

    const setPriority = (imageIndices: RangeInput, priority: number) => {
      this.connected.then(() => {
        const targets = mr.subtract(
          toRange(imageIndices),
          mr.normalize(this.loadedIndices)
        );
        if (0 < targets.length) {
          this.transferConnection!.setPriority(mr.flatten(targets), priority);
        }
      });
    };

    const getVolume = (): DicomVolume | null => {
      if (!this.meta || this.streaming) return null;
      if (!this.volume)
        this.volume = this.createVolume(
          this.meta,
          this.partialVolumeDescriptor
        );

      return this.volume;
    };

    const loadedImages = (): number[] => {
      return Array.from(this.loadedIndices.values());
    };

    const abort = () => {
      this.transferConnection?.abort();
      emitter.emit('abort', { target: this });
    };

    const pause = () => {
      this.transferConnection?.pause();
    };

    const resume = () => {
      this.transferConnection?.resume();
    };

    const loadController = Object.assign(emitter, {
      getVolume: getVolume.bind(this),
      loadedImages: loadedImages.bind(this),
      setPriority: setPriority.bind(this),
      abort: abort.bind(this),
      pause: pause.bind(this),
      resume: resume.bind(this)
    });

    return loadController;
  }

  private async _doLoadMeta(): Promise<DicomVolumeMetadata> {
    const cacheKey = this.createKey('metadata');
    let meta: DicomVolumeMetadata | undefined;
    meta = await this.cache.getMetadata(cacheKey);
    if (!meta) {
      meta = (await this.rsHttpClient.request(
        `series/${this.seriesUid}/metadata`,
        createRequestParams(
          this.partialVolumeDescriptor,
          this.estimateWindowType
        )
      )) as DicomVolumeMetadata;
      await this.cache.putMetadata(cacheKey, meta);
    }
    this.meta = meta;
    return meta;
  }

  public async loadMeta(): Promise<DicomVolumeMetadata> {
    if (this.meta) return this.meta;
    if (this.loadingMetaPromise) return await this.loadingMetaPromise;
    this.loadingMetaPromise = this._doLoadMeta();
    return await this.loadingMetaPromise;
  }

  private async _doLoadVolume(): Promise<DicomVolume> {
    if (!this.meta) throw new Error('Medatadata not loaded yet');
    if (!this.volume)
      this.volume = this.createVolume(this.meta, this.partialVolumeDescriptor);

    const cacheKey = this.createKey('buffer');
    const buffer: ArrayBuffer | undefined =
      await this.cache.getVolume(cacheKey);
    if (buffer) {
      this.volume.assign(buffer as ArrayBuffer);
    } else {
      await this._doSequentialLoading(
        this.meta,
        this.volume.insertSingleImage.bind(this.volume)
      );
      this.cache.putVolume(cacheKey, this.volume.data);
    }

    return this.volume;
  }

  /** Stream directly to an external owner instead of allocating a DicomVolume. */
  public loadSlices(
    insert: (index: number, buffer: ArrayBuffer) => Promise<void>
  ): Promise<void> | undefined {
    // Local consumers and volume caches need an intact DicomVolume.
    if (
      this.storage === 'main' ||
      this.volume ||
      this.cache !== nullVolumeCache
    )
      return undefined;
    if (!this.meta || this.streaming)
      throw new Error('Volume loader unavailable.');
    this.streaming = true;
    return this._doSequentialLoading(this.meta, insert);
  }

  private _doSequentialLoading(
    meta: DicomVolumeMetadata,
    insert: (index: number, buffer: ArrayBuffer) => void | Promise<void>
  ) {
    return new Promise<void>((resolve, reject) => {
      this.loadedIndices = new Set<number>();
      const onAbort = () =>
        reject(new DOMException('Transfer aborted', 'AbortError'));
      this.loadController.addEventListener('abort', onAbort, { once: true });
      const received = (imageIndex: number) => {
        this.loadedIndices.add(imageIndex);

        const finished = this.loadedIndices.size;
        const total = meta.voxelCount[2];

        this.loadController.emit('progress', {
          target: this,
          imageIndex,
          finished,
          total
        });

        if (finished === total) {
          this.loadController.removeEventListener('abort', onAbort);
          resolve();
        }
      };

      const handler = (index: number, buffer: ArrayBuffer) => {
        const pending = insert(index, buffer);
        if (pending) return pending.then(() => received(index));
        received(index);
      };
      const errorHandler = (message: string) => {
        this.loadController.removeEventListener('abort', onAbort);
        this.transferConnection?.abort();
        this.loadController.emit('error', { target: this, message });
        reject(new Error(message));
      };

      this.transferConnection = this.transferConnectionFactory(
        {
          seriesUid: this.seriesUid,
          partialVolumeDescriptor: this.partialVolumeDescriptor
        },
        handler,
        errorHandler
      );

      this.resolveConnected && this.resolveConnected();
    });
  }

  private createVolume(
    meta: DicomVolumeMetadata,
    partialVolumeDescriptor?: PartialVolumeDescriptor
  ) {
    const voxelCount: typeof meta.voxelCount = partialVolumeDescriptor
      ? [
          meta.voxelCount[0],
          meta.voxelCount[1],
          partialVolumeDescriptorToArray(partialVolumeDescriptor).length
        ]
      : meta.voxelCount;
    const volume = new DicomVolume(voxelCount, meta.pixelFormat);
    volume.setVoxelSize(meta.voxelSize);
    if (meta.dicomWindow) volume.dicomWindow = meta.dicomWindow;
    if (meta.estimatedWindow) volume.estimatedWindow = meta.estimatedWindow;
    return volume;
  }

  public async loadVolume(): Promise<DicomVolume> {
    if (this.streaming) throw new Error('The volume is stored in a worker.');
    if (!this.meta) throw new Error('Medatadata not loaded yet');
    if (this.loadingVolumePromise) return await this.loadingVolumePromise;
    this.loadingVolumePromise = this._doLoadVolume();
    return await this.loadingVolumePromise;
  }

  private createKey(suffix: string): string {
    const pvd = this.partialVolumeDescriptor;
    const pvdStr = pvd ? `:${pvd.start}:${pvd.end}:${pvd.delta}` : ':full';
    return this.seriesUid + pvdStr + '.' + suffix;
  }
}
