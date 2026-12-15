import RawVolumeMprImageSource, {
  type RawVolumeMprImageSourceOptions
} from './RawVolumeMprImageSource.ts';

export type WebGlRawVolumeMprImageSourceOptions =
  RawVolumeMprImageSourceOptions;

/** Use WebGL 2 once loading completes, retaining Wasm for fallback and Wand. */
export default class WebGlRawVolumeMprImageSource extends RawVolumeMprImageSource {
  protected override readonly preferWebGl2 = true;

  constructor(options: WebGlRawVolumeMprImageSourceOptions) {
    super({ draftInterval: 200, ...options });
  }

  get fallbackReason() {
    return this.fallback;
  }
}
