import VoxelCloud from '../annotation/VoxelCloud.ts';
import VoxelCloudLayers from './VoxelCloudLayers.ts';
import type MprImageSource from '../image-source/MprImageSource.ts';
import type Annotation from '../annotation/Annotation.ts';
import type Composition from '../Composition.ts';
import type {
  DrawResult,
  ViewStateResizeTransformer
} from '../image-source/ImageSource.ts';
import { isDraft } from '../image-source/ImageSource.ts';
import type LoadingIndicator from '../interface/LoadingIndicator.ts';
import type { Tool } from '../tool/Tool.ts';
import type ViewState from '../ViewState.ts';
import defaultLoadingIndicator from './defaultLoadingIndicator.ts';
import ViewerEvent from './ViewerEvent.ts';
import TypedEventTarget from '../TypedEventTarget.ts';

/**
 * Viewer is the main component of CIRCUS RS, and wraps a HTML canvas element
 * and displays a specified image along with various annotations.
 * Displayed object is determined by `viewState` and `imageSource`.
 */
export interface ViewerEventMap {
  stateChange: { prevState: ViewState | undefined; state: ViewState };
  requestingStateChange: {
    prevState: ViewState | undefined;
    state: ViewState;
  };
  imageReady: void;
  /** Cancel to replace the default canvas message with application UI. */
  imageError: { error: Error; message: string };
  compositionChange: Composition;
  toolchanged: { before: Tool | undefined; after: Tool | undefined };
}

export default class Viewer extends TypedEventTarget<ViewerEventMap> {
  public canvas: HTMLCanvasElement;
  private rootDiv: HTMLDivElement;

  private viewState: ViewState | undefined;
  private requestingViewState: ViewState | undefined;

  private composition: Composition | undefined;

  private activeTool: Tool | undefined = undefined;

  private voxelLayers?: VoxelCloudLayers;
  private cachedSourceImage: ImageData | undefined = undefined;
  private cachedSourceImageIsDraft: boolean | undefined = undefined;

  private hoveringAnnotation: Annotation | undefined = undefined;

  private loadingIndicator: LoadingIndicator;

  /**
   * primaryEventTarget captures all UI events happened within the canvas
   * before other elements handle this, typically while dragging.
   */
  public primaryEventTarget: any;

  /**
   * backgroundEventTarget handles all UI events after other elements.
   */
  public backgroundEventTarget: any;

  private boundRender: () => void;
  private boundEventHandler: (event: MouseEvent | TouchEvent) => void;

  private imageReady: boolean = false;
  private imageFailure?: { message: string; show: boolean };

  private isDragging: boolean = false;

  public getDraggingState(): boolean {
    return this.isDragging;
  }

  /**
   * When render() is called while there is already another rendering procedure in progress,
   * We will keep that render Promise with a "suspended" status.
   * After the current rendering is finished, the last suspended one will be used.
   * This can prevent the imageSource's draw() method from being called too frequently.
   */
  private nextRender: Promise<any> | null = null;

  /**
   * Holds the current rendering promise which is actually processing ImageSource#draw().
   */
  private currentRender: Promise<any> | null = null;

  private abortController: AbortController;

  private disposed = false;

  private readonly resizeObserver: ResizeObserver;
  // Keep the displayed frame intact until its replacement is ready.
  private pendingResolution?: [number, number];

  /**
   * Change state when viewer size is changed. This function is provided by ImageSource.
   */
  private viewStateResizeTransformer: ViewStateResizeTransformer | undefined;

  private createCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    return canvas;
  }

  public resizeCanvas(): void {
    const { offsetWidth: width, offsetHeight: height } = this.rootDiv;
    if (width && height) this.setResolution(width, height);
  }

  constructor(div: HTMLDivElement) {
    super();

    if (!(div instanceof HTMLDivElement)) {
      throw new Error('Tried to create a viewer without a container');
    }

    // Used to cancel the subsequent results after intial result
    this.abortController = new AbortController();

    // Removes everything which was already in the div
    div.innerHTML = '';
    const canvas = this.createCanvas();
    this.canvas = canvas;
    this.rootDiv = div;
    div.appendChild(canvas);
    this.setResolution(div.offsetWidth, div.offsetHeight);

    this.boundEventHandler = this.canvasEventHandler.bind(this);
    canvas.addEventListener('touchstart', this.boundEventHandler);
    canvas.addEventListener('touchend', this.boundEventHandler);
    canvas.addEventListener('touchmove', this.boundEventHandler);
    canvas.addEventListener('mousedown', this.boundEventHandler);
    canvas.addEventListener('mouseup', this.boundEventHandler);
    canvas.addEventListener('mousemove', this.boundEventHandler);
    canvas.addEventListener('dblclick', this.boundEventHandler);
    canvas.addEventListener('wheel', this.boundEventHandler);

    this.boundRender = () => void this.render();

    this.loadingIndicator = defaultLoadingIndicator;

    // Ignore the initial notification if the caller set a custom resolution.
    let width = canvas.width;
    let height = canvas.height;
    this.resizeObserver = new ResizeObserver(() => {
      if (width === div.offsetWidth && height === div.offsetHeight) return;
      width = div.offsetWidth;
      height = div.offsetHeight;
      this.handleResize();
    });
    this.resizeObserver.observe(div, { box: 'border-box' });
  }

  public getViewport(): [number, number] {
    return [this.canvas.clientWidth, this.canvas.clientHeight];
  }

  /** Target resolution for the latest view, including an in-flight resize. */
  public getResolution(): [number, number] {
    if (this.pendingResolution) return [...this.pendingResolution];
    return [this.canvas.width, this.canvas.height];
  }

  public setResolution(width: number, height: number): void {
    this.pendingResolution = undefined;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  // A failed image can clear the view state before mouseup reaches the viewer.
  private endDrag() {
    if (!this.isDragging) return;
    this.isDragging = false;
    for (const type of [
      'mousemove',
      'mouseup',
      'touchmove',
      'touchend'
    ] as const) {
      document.documentElement.removeEventListener(
        type,
        this.boundEventHandler
      );
      this.canvas.addEventListener(type, this.boundEventHandler);
    }
  }

  private canvasEventHandler(originalEvent: MouseEvent | TouchEvent): void {
    // Suppress all event when the viewer is not initialized
    if (!this.composition || !this.viewState) return;

    let eventType = originalEvent.type;
    const startsDrag = eventType === 'mousedown' || eventType === 'touchstart';
    if (startsDrag || eventType === 'wheel') {
      // Tools can suppress the default focus change and block keyboard shortcuts.
      const active = this.canvas.ownerDocument.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement
      ) {
        active.blur();
        // A blur handler can unmount the viewer.
        if (!this.composition || !this.viewState || this.disposed) return;
      }
    }
    const documentElement = document.documentElement as HTMLElement;

    // Emulate "drag and drop" events by swapping the event type
    if (startsDrag) {
      eventType = 'dragstart';
      this.isDragging = true;

      // register additional mouse handlers to listen events outside of canvas while dragging
      this.canvas.removeEventListener('mouseup', this.boundEventHandler);
      this.canvas.removeEventListener('mousemove', this.boundEventHandler);
      this.canvas.removeEventListener('touchend', this.boundEventHandler);
      this.canvas.removeEventListener('touchmove', this.boundEventHandler);
      documentElement.addEventListener('touchmove', this.boundEventHandler);
      documentElement.addEventListener('touchend', this.boundEventHandler);
      documentElement.addEventListener('mousemove', this.boundEventHandler);
      documentElement.addEventListener('mouseup', this.boundEventHandler);
    } else if (this.isDragging) {
      if (eventType === 'mouseup' || eventType === 'touchend') {
        eventType = 'dragend';
        this.endDrag();
      } else if (eventType === 'mousemove' || eventType === 'touchmove') {
        eventType = 'drag';
        originalEvent.preventDefault();
      }
    }

    const event = new ViewerEvent(this, eventType, originalEvent);
    event.shiftKey = originalEvent.shiftKey;
    event.ctrlKey = originalEvent.ctrlKey;

    // Cancel default behavior by default for wheel, dblclick and touchmove events
    if (eventType === 'wheel') originalEvent.preventDefault();
    if (eventType === 'dblclick') originalEvent.preventDefault();
    if (originalEvent.type === 'touchmove') originalEvent.preventDefault();

    if (this.primaryEventTarget) {
      event.dispatch(this.primaryEventTarget);
    }
    for (const annotation of [...this.composition.annotations].reverse()) {
      event.dispatch(annotation);
    }
    if (this.backgroundEventTarget) {
      event.dispatch(this.backgroundEventTarget);
    }
  }

  public setHoveringAnnotation(anno: Annotation | undefined): void {
    this.hoveringAnnotation = anno;
  }

  public getHoveringAnnotation(): Annotation | undefined {
    return this.hoveringAnnotation;
  }

  public setCursorStyle(cursor: string): void {
    this.canvas.style.cursor = cursor;
  }

  /**
   * Synchronously draws the image fetched from the image source, along with
   * all the annotations associated with the composition.
   * This function is automatically called when ImageSource.draw() has
   * returned an image (either draft or final),
   * but can be called arbitrary times when annotations are updated.
   */
  public renderAnnotations(): void {
    const comp = this.composition;
    if (!comp || this.imageFailure || this.pendingResolution) return;

    const image = this.cachedSourceImage;
    if (image) this.renderImageDataToCanvas(image);

    const viewState = this.viewState;
    if (!viewState) return;

    const draw = (annotation: Annotation) =>
      annotation.draw(this, viewState, {
        hover: this.hoveringAnnotation === annotation,
        draftImage: this.cachedSourceImageIsDraft,
        requestingViewState: this.requestingViewState
      });

    const annotations = comp.annotations;
    const first = annotations.findIndex(a => a instanceof VoxelCloud);
    const spacing = (comp.imageSource as MprImageSource).metadata?.voxelSize;
    if (first < 0 || viewState.type !== 'mpr' || !spacing) {
      this.voxelLayers = undefined;
      annotations.forEach(draw);
      return;
    }

    let last = annotations.length - 1;
    while (!(annotations[last] instanceof VoxelCloud)) last--;
    for (let i = 0; i < first; i++) draw(annotations[i]);
    const group = annotations.slice(first, last + 1);
    if (
      group.every(
        (a): a is VoxelCloud =>
          a instanceof VoxelCloud &&
          !a.debugPoint &&
          a.draw === VoxelCloud.prototype.draw
      )
    ) {
      this.voxelLayers ??= new VoxelCloudLayers();
      this.voxelLayers.draw(this.canvas, viewState, spacing, group);
    } else {
      // Preserve the stacking of intervening annotations and custom draw methods.
      this.voxelLayers = undefined;
      group.forEach(draw);
    }
    for (let i = last + 1; i < annotations.length; i++) draw(annotations[i]);
  }

  private renderImageDataToCanvas(image: ImageData): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get canvas context.');
    ctx.putImageData(image, 0, 0);
  }

  /**
   * Requests the rendering of the viewer using the current view state.
   * This can be called very frequently (eg, 60 times/sec),
   * but it may not trigger the actual rendering procedure because
   * you cannot have more than one rendering paths running simultaneously.
   * The returned promise will be rejected when this request was skipped.
   * @return {Promise<boolean>} A promise object that resolves with a
   * boolean indicating whether actual rendering happened (true) or not (false).
   */
  public render(): Promise<boolean> {
    if (this.imageFailure) return Promise.resolve(false);
    // Wait only if there is another render() in progress
    let waiter: Promise<void> = Promise.resolve();
    if (!this.composition) {
      return Promise.reject(new Error('Composition not set'));
    }
    if (this.composition.imageSource === null) {
      return Promise.reject(new Error('Composition not initialized'));
    }
    if (!this.imageReady) waiter = this.composition.imageSource.ready();
    const current = this.currentRender;
    // A failed draw must not reject the next queued request as well.
    if (current) waiter = waiter.then(() => current.catch(() => {}));
    const composition = this.composition;
    const src = composition.imageSource;

    const p: Promise<boolean> = waiter.then(async () => {
      const viewState = this.requestingViewState || this.viewState;
      if (!viewState) return false;
      const [width, height] = this.getResolution();

      const handleImageDraw = (
        drawnState: ViewState,
        drawResult: DrawResult
      ) => {
        if (this.currentRender !== p) return true; // happens on subsequent results

        if (this.pendingResolution) {
          const [w, h] = this.pendingResolution;
          if (width !== w || height !== h) {
            // A newer resize is queued. Never paint an obsolete frame.
            this.currentRender = null;
            return false;
          }
          this.setResolution(width, height);
        }

        const prevState = this.viewState;
        if (prevState !== drawnState) {
          this.viewState = drawnState;
        }

        if (this.requestingViewState === drawnState)
          this.requestingViewState = undefined;

        if (isDraft(drawResult)) {
          this.cachedSourceImageIsDraft = true;
          this.cachedSourceImage = drawResult.draft;
          if (!this.nextRender) {
            drawResult
              .next()
              .then(drawResult => handleImageDraw(drawnState, drawResult))
              .catch(error => {
                if (this.currentRender === p)
                  this.failImage(composition, error);
              });
          }
        } else {
          this.cachedSourceImageIsDraft = false;
          this.cachedSourceImage = drawResult;
        }

        if (!isDraft(drawResult) || this.nextRender) {
          this.currentRender = null;
        }

        this.renderAnnotations();

        if (prevState !== drawnState) {
          this.emit('stateChange', { prevState, state: drawnState });
        }

        return true;
      };

      // Now there is no rendering in progress.
      if (this.nextRender !== p) {
        // I am expired because another render() method was called after this
        return false;
      }
      // I am the most recent render() call.
      // It's safe to call draw() now.
      // Stop draft refreshes from the previous view before requesting another frame.
      if (this.currentRender) {
        this.abortController.abort();
        this.abortController = new AbortController();
      }
      this.currentRender = p;
      this.nextRender = null;
      let result: DrawResult;
      try {
        result = await src.draw(this, viewState, this.abortController.signal);
      } catch (error) {
        if (this.currentRender === p) {
          this.currentRender = null;
          // Restore interaction with the visible frame unless a replacement is queued.
          if (this.pendingResolution && this.viewState && !this.nextRender) {
            this.pendingResolution = undefined;
            this.requestingViewState = undefined;
          }
        }
        throw error;
      }
      return handleImageDraw(viewState, result);
    });
    // Remember this render() call as the most recent one,
    // possibly overwriting and expiring the previous nextRender
    this.nextRender = p;
    // Internal callers render without awaiting. Preserve rejection for callers
    // that explicitly await render(), but ignore obsolete draws.
    p.catch(error => {
      if (!this.nextRender || this.nextRender === p)
        this.failImage(composition, error);
    });
    return p;
  }

  /**
   * Cancels the render
   */
  public cancelNextRender(): void {
    this.nextRender = null;
  }

  /**
   * Sets the view state and re-renders the viewer.
   */
  public setState(viewState: ViewState): void {
    const prevRequestingState = this.requestingViewState || this.viewState;
    if (this.imageFailure || prevRequestingState === viewState) return;

    this.requestingViewState = viewState;
    this.emit('requestingStateChange', {
      prevState: prevRequestingState,
      state: viewState
    });

    this.renderAnnotations();
    this.render();
  }

  /**
   * Returns the rendered current view state.
   */
  public getState(): ViewState | undefined {
    return this.viewState;
  }

  /**
   * Returns the requesting view state.
   */
  public getRequestingState(): ViewState | undefined {
    return this.requestingViewState;
  }

  /**
   * Returns the requesting view state if any, or the rendered one.
   * Tools that change the view state should start from this,
   * because the rendered state lags behind while rendering.
   */
  public getLatestState(): ViewState | undefined {
    return this.requestingViewState ?? this.viewState;
  }

  private detachCurrentComposition(): void {
    if (!this.composition) return;
    this.endDrag();
    // An outstanding worker reply must never paint over another series.
    this.currentRender = null;
    if (this.pendingResolution) this.setResolution(...this.pendingResolution);
    this.abortController.abort();
    this.voxelLayers = undefined;
    this.cachedSourceImage = undefined;
    this.viewState = undefined;
    this.requestingViewState = undefined;
    this.composition.removeEventListener('viewerChange', this.boundRender);
    this.composition.unregisterViewer(this);
    this.composition = undefined;
    this.imageFailure = undefined;
  }

  /**
   * Sets the loading indicator.
   * @param indicator The loading indicator.
   */
  public setLoadingIndicator(indicator: LoadingIndicator) {
    this.loadingIndicator = indicator;
  }

  /**
   * ImageSource handling methods
   */
  public setComposition(composition: Composition): void {
    if (this.composition === composition) return;
    if (this.composition) {
      this.cancelNextRender();
      this.detachCurrentComposition();
    }

    if (this.abortController.signal.aborted)
      this.abortController = new AbortController();
    this.composition = composition;
    this.composition.registerViewer(this);
    this.imageReady = false;

    if (this.canvas.width && this.canvas.height)
      this.startLoadingIndicator(composition);

    const source = composition.imageSource;
    source
      .ready()
      .then(() => {
        if (this.composition !== composition) return;
        this.imageReady = true;
        this.initializeView();
        return source.loaded?.();
      })
      .catch(error => this.failImage(composition, error));
    this.composition.addEventListener('viewerChange', this.boundRender);
    this.emit('compositionChange', composition);
  }

  private failImage(composition: Composition, cause: unknown) {
    if (this.composition !== composition || this.imageFailure || this.disposed)
      return;
    const error = cause instanceof Error ? cause : new Error(String(cause));
    const message = error.message || 'Unable to display the image.';
    const failure = { message, show: false };
    this.imageFailure = failure;
    this.endDrag();
    this.imageReady = false;
    this.cancelNextRender();
    this.currentRender = null;
    this.abortController.abort();
    this.viewState = this.requestingViewState = undefined;
    this.cachedSourceImage = undefined;
    if (this.pendingResolution) this.setResolution(...this.pendingResolution);
    this.canvas
      .getContext('2d')
      ?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    failure.show = this.dispatchEvent(
      new CustomEvent<ViewerEventMap['imageError']>('imageError', {
        cancelable: true,
        detail: { error, message }
      })
    );
    if (this.imageFailure === failure) this.drawImageError();
  }

  private drawImageError() {
    if (!this.imageFailure?.show) return;
    const { width, height } = this.canvas;
    const ctx = this.canvas.getContext('2d');
    if (!ctx || !width || !height) return;
    ctx.save();
    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'white';
    ctx.font = 'bold 16px sans-serif';
    const maxWidth = Math.max(1, width - 24);
    ctx.fillText('Image unavailable', width / 2, height / 2 - 14, maxWidth);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#ddd';
    ctx.fillText(
      this.imageFailure.message,
      width / 2,
      height / 2 + 12,
      maxWidth
    );
    ctx.restore();
  }

  private startLoadingIndicator(composition: Composition): void {
    const drawLoadingIndicator = (time: number) => {
      if (
        this.imageFailure ||
        this.viewState ||
        this.disposed ||
        this.composition !== composition
      )
        return;
      const ctx = this.canvas.getContext('2d')!;
      this.loadingIndicator(ctx, time);
      requestAnimationFrame(drawLoadingIndicator);
    };
    requestAnimationFrame(drawLoadingIndicator);
  }

  private initializeView(): void {
    // A viewer mounted in a hidden container cannot fit its initial section yet.
    if (
      !this.composition ||
      !this.imageReady ||
      !this.canvas.width ||
      !this.canvas.height
    )
      return;
    const { imageSource } = this.composition;
    this.viewStateResizeTransformer = imageSource.getResizeTransformer();
    this.setState(imageSource.initialState(this));
    this.emit('imageReady');
  }

  public clearComposition(): void {
    if (this.composition) {
      this.cancelNextRender();
      this.detachCurrentComposition();
    }
    this.composition = undefined;
  }

  public getComposition(): Composition | undefined {
    return this.composition;
  }

  public setActiveTool(tool: Tool | undefined): void {
    const before = this.activeTool;
    if (tool === before) return;
    if (before) before.deactivate(this);
    if (tool) tool.activate(this);
    this.activeTool = tool;

    this.emit('toolchanged', { before, after: this.activeTool });
  }

  public getActiveTool(): Tool | undefined {
    return this.activeTool;
  }

  public handleResize(): void {
    const { offsetWidth: width, offsetHeight: height } = this.rootDiv;
    if (!width || !height) return;
    const before = this.getResolution();
    if (width === before[0] && height === before[1]) return;

    if (this.imageFailure) {
      this.setResolution(width, height);
      this.drawImageError();
      return;
    }

    // Start from the latest request, which may be ahead of the rendered state
    const prevState = this.getLatestState();
    if (!prevState || !this.viewStateResizeTransformer) {
      this.setResolution(width, height);
      if (this.composition && (!before[0] || !before[1]))
        this.startLoadingIndicator(this.composition);
      this.initializeView();
      return;
    }
    const after: [number, number] = [width, height];
    const nextState = this.viewStateResizeTransformer(prevState, before, after);
    this.pendingResolution = after;
    if (nextState === prevState) void this.render();
    else this.setState(nextState);
  }

  /**
   * Dispose viewer
   */
  public dispose(): void {
    this.cancelNextRender();
    this.detachCurrentComposition();
    this.abortController.abort();
    this.resizeObserver.disconnect();
    this.disposed = true;
  }

  // Listeners cannot be removed all at once, so stop notifying after dispose
  override emit(
    ...args: Parameters<TypedEventTarget<ViewerEventMap>['emit']>
  ): void {
    if (this.disposed) return;
    super.emit(...args);
  }
}
