import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import * as rs from '@utrad-ical/circus-rs';
import type { OrientationString } from '@utrad-ical/circus-rs';
import {
  createOrthogonalMprSection,
  sectionTo2dViewState
} from '@utrad-ical/circus-rs';
import type { Tool as ToolBaseClass } from '@utrad-ical/circus-rs';
import { toolFactory } from '@utrad-ical/circus-rs';
import { setImmediate } from '@utrad-ical/circus-rs';
import classnames from 'classnames';
import React, { useEffect, useRef, useState } from 'react';
import useEffectEvent from '#utils/useEffectEvent.ts';

export const createViewerScrollbar = (
  viewer: rs.Viewer,
  settings: UserPreferences['scrollBarsInfo']
) => {
  if (!settings?.visibility || settings.visibility === 'none') return;
  return new rs.Scrollbar(viewer, {
    size: settings.size === 'large' ? 30 : 20,
    position: settings.position,
    visibility: settings.visibility
  });
};

export const setOrthogonalOrientation = (orientation: OrientationString) => {
  return (viewer: rs.Viewer, initialViewState: rs.MprViewState) => {
    if (initialViewState.type !== 'mpr') return;
    const src = viewer.getComposition()!.imageSource as rs.MprImageSource;
    const mmDim = src.mmDim();
    const { voxelCount, voxelSize } = src.metadata!;
    const axis =
      orientation === 'axial' ? 2 : orientation === 'coronal' ? 1 : 0;
    const middle = Math.floor(voxelCount[axis] / 2);
    const newState: rs.MprViewState = {
      ...initialViewState,
      section: createOrthogonalMprSection(
        viewer.getResolution(),
        mmDim,
        orientation,
        (middle + 0.5) * voxelSize[axis]
      )
    };
    return newState;
  };
};

export const getInitial2dViewState = (
  viewer: rs.Viewer,
  initialViewState: rs.TwoDimensionalViewState
) => {
  if (initialViewState.type !== '2d') return;
  const src = viewer.getComposition()!
    .imageSource as rs.TwoDimensionalImageSource;
  const mmDim = src.mmDim();
  const section = createOrthogonalMprSection(
    viewer.getResolution(),
    mmDim,
    'axial',
    0
  );
  const newState = sectionTo2dViewState(initialViewState, section);
  return newState;
};

const defaultTool = toolFactory('pager');

export type InitialStateSetterFunc<T extends rs.ViewState> = (
  viewer: rs.Viewer,
  state: T,
  id?: string | number
) => T;

export type StateChangerFunc<T extends rs.ViewState> = (
  state: T,
  viewer: rs.Viewer,
  id?: string | number
) => T;

/**
 * StateChanger is used to change the view state of a Viewer imperatively.
 */
export interface StateChanger<T extends rs.ViewState> {
  (changeFunc: StateChangerFunc<T>): void;
  on: (cb: (changeFunc: StateChangerFunc<T>) => void) => void;
  off: (cb: (changeFunc: StateChangerFunc<T>) => void) => void;
}

export const createStateChanger = <T extends rs.ViewState = rs.ViewState>() => {
  const listeners = new Set<(changeFunc: StateChangerFunc<T>) => void>();
  const changer: StateChanger<T> = changeFunc => {
    listeners.forEach(cb => cb(changeFunc));
  };
  changer.on = cb => listeners.add(cb);
  changer.off = cb => listeners.delete(cb);
  return changer;
};

const noop = () => {};

/**
 * Wraps CIRCUS RS Dicom Viewer.
 */
const ImageViewer: React.FC<{
  className?: string;
  composition?: rs.Composition;
  stateChanger?: StateChanger<any>;
  tool?: ToolBaseClass;
  initialStateSetter?: InitialStateSetterFunc<any>;
  id?: string | number;
  onCreateViewer?: (viewer: rs.Viewer, id?: string | number) => void;
  onDestroyViewer?: (viewer: rs.Viewer) => void;
  onImageError?: (message: string) => void;
  onViewStateChange?: (viewer: rs.Viewer, id?: string | number) => void;
  onMouseUp?: () => void;
  onMouseDown?: (id?: string | number) => void;
  activeKeydown?: boolean;
}> = props => {
  const {
    className,
    composition,
    stateChanger,
    tool = defaultTool,
    id,
    initialStateSetter,
    onCreateViewer = noop,
    onDestroyViewer = noop,
    onImageError,
    onViewStateChange = noop,
    onMouseUp = noop,
    onMouseDown = noop,
    activeKeydown = false
  } = props;

  const [viewer, setViewer] = useState<rs.Viewer | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialStateSet = useRef<boolean>(false);

  const savedInitialStateSetter = useEffectEvent(initialStateSetter || noop);
  const hasInitialStateSetter = !initialStateSetter;

  const handleImageError = useEffectEvent(
    (event: CustomEvent<rs.ViewerEventMap['imageError']>) => {
      if (!onImageError) return;
      event.preventDefault();
      onImageError(event.detail.message);
    }
  );

  // Handle creation of viewer
  useEffect(() => {
    const viewer = new rs.Viewer(containerRef.current!);
    viewer.addEventListener('imageError', handleImageError);
    onCreateViewer(viewer, id);
    setViewer(viewer);
    viewer.addEventListener('imageReady', () => {
      if (!hasInitialStateSetter) {
        const baseState = composition!.imageSource.initialState(viewer);
        const viewState = savedInitialStateSetter(viewer, baseState, id);
        viewer.setState(viewState);
      }
      initialStateSet.current = true;
    });
    return () => {
      onDestroyViewer(viewer);
      viewer.dispose();
    };
  }, [id, onCreateViewer, onDestroyViewer, composition, hasInitialStateSetter]);

  // Handle view state change
  useEffect(() => {
    if (!viewer) return;
    const handler = () => {
      if (initialStateSet.current) onViewStateChange(viewer, id);
    };
    viewer.addEventListener('stateChange', handler);
    return () => {
      viewer.removeEventListener('stateChange', handler);
    };
  }, [viewer, onViewStateChange, id]);

  // Handle onMouseUp
  useEffect(() => {
    const container = containerRef.current!;
    container.addEventListener('mouseup', onMouseUp);
    return () => {
      container.removeEventListener('mouseup', onMouseUp);
    };
  }, [onMouseUp]);

  // Handle onMouseUp
  useEffect(() => {
    if (!id) return;
    const container = containerRef.current!;
    const handleMouseDown = () => onMouseDown(id);
    container.addEventListener('mousedown', handleMouseDown);
    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onMouseDown, id]);

  // Handle composition change
  useEffect(() => {
    if (!viewer || !composition) return;
    if (viewer.getComposition() === composition) return;
    // Ensure borowser rendering at least once.
    let cancelled = false;
    setImmediate(() => {
      if (!cancelled) viewer.setComposition(composition);
    });
    initialStateSet.current = false;
    return () => {
      cancelled = true;
      viewer.clearComposition();
    };
  }, [viewer, composition]);

  // Handle stateChanger
  useEffect(() => {
    if (!stateChanger) return;
    const handleChangeState = (changer: StateChangerFunc<rs.ViewState>) => {
      if (!viewer) return;
      const viewState = viewer.getLatestState();
      if (!viewState) return;
      viewer.setState(changer(viewState, viewer, id));
    };
    stateChanger.on(handleChangeState);
    return () => {
      stateChanger.off(handleChangeState);
    };
  }, [viewer, stateChanger, id]);

  // Handle tool change
  useEffect(() => {
    if (!viewer) return;
    viewer.setActiveTool(tool);
  }, [viewer, tool]);

  // Handle keydown to simulate wheel event
  useEffect(() => {
    const container = containerRef.current!;
    const handleKeydown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLAnchorElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLButtonElement
      )
        return;
      const canvas = container.querySelector('canvas');
      if (canvas && activeKeydown) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          const wheelEvent = new WheelEvent('wheel', { deltaY: 1 });
          canvas.dispatchEvent(wheelEvent);
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          const wheelEvent = new WheelEvent('wheel', { deltaY: -1 });
          canvas.dispatchEvent(wheelEvent);
        }
      }
    };
    window.addEventListener('keydown', handleKeydown);
    return () => {
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [activeKeydown]);

  return (
    <div className={classnames('image-viewer', className)} ref={containerRef} />
  );
};

export default ImageViewer;
