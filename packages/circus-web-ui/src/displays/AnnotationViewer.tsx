import type {
  Annotation,
  MprViewState,
  Tool,
  Vector3D
} from '@utrad-ical/circus-rs';
import {
  Composition,
  RawData,
  toolFactory,
  VoxelCloud,
  WebGlRawVolumeMprImageSource
} from '@utrad-ical/circus-rs';
import classnames from 'classnames';
import type { CSSProperties } from 'react';
import React, { useContext, useEffect, useRef, useState } from 'react';
import type { StateChangerFunc } from '@utrad-ical/circus-ui-kit';
import { ImageViewer } from '@utrad-ical/circus-ui-kit';
import { CsResultsContext } from '@utrad-ical/circus-ui-kit';
import type { ColorDefinition } from './utils/color.ts';
import { normalizeColor } from './utils/color.ts';
import { useVolumeLoaders } from '@utrad-ical/circus-ui-kit';
import styles from './AnnotationViewer.module.css';

type ToolName = 'pager' | 'zoom' | 'pan';

interface EllipseAnnotation {
  type: 'ellipse';
  color: ColorDefinition;
}

interface VoxelsAnnotation {
  type: 'voxels';
  origin: Vector3D;
  size: Vector3D;
  volume: ArrayBuffer;
  color: ColorDefinition;
}

export type AnnotationDef = EllipseAnnotation | VoxelsAnnotation;

const buildAnnotation = (def: AnnotationDef): Annotation => {
  switch (def.type) {
    case 'voxels': {
      const cloud = new VoxelCloud();
      cloud.origin = def.origin;
      const rawData = new RawData(def.size, 'binary');
      rawData.assign(def.volume);
      cloud.volume = rawData;
      const nColor = normalizeColor(def.color);
      cloud.color = nColor.color;
      cloud.alpha = nColor.alpha;
      return cloud;
    }
  }
  throw new TypeError('Invalid type');
};

/**
 * AnnotationViewer wraps Viewer and provides more convenient
 * way to display volumes along with annotations.
 * This is less flexible than normal Viewer but easier to use.
 */
export const AnnotationViewer: React.FC<{
  volumeId?: number;
  initialStateSetter?: StateChangerFunc<MprViewState>;
  toolName?: ToolName;
  width?: number;
  height?: number;
  annotations?: AnnotationDef[];
}> = props => {
  const {
    volumeId = 0,
    toolName = 'pager',
    initialStateSetter,
    annotations = [],
    width,
    height
  } = props;
  const {
    job: { series }
  } = useContext(CsResultsContext);
  const [composition, setComposition] = useState<Composition | null>(null);

  const toolsRef = useRef<{ [name in ToolName]: Tool }>();
  toolsRef.current ??= {
    pager: toolFactory('pager'),
    pan: toolFactory('pan'),
    zoom: toolFactory('zoom')
  };
  const tools = toolsRef.current;

  const [volumeLoader] = useVolumeLoaders([series[volumeId]], 'worker') ?? [
    null
  ];

  useEffect(() => {
    if (!volumeLoader) return;

    const src = new WebGlRawVolumeMprImageSource({ volumeLoader });
    const composition = new Composition(src);
    setComposition(composition);
    return () => composition.dispose();
  }, [volumeLoader]);

  useEffect(() => {
    if (!composition) return;
    composition.removeAllAnnotations();
    annotations.forEach(annotationDef => {
      composition.addAnnotation(buildAnnotation(annotationDef));
    });
    composition.annotationUpdated();
  }, [composition, annotations]);

  if (!composition) return null;

  return (
    <div
      className={classnames('annotation-viewer', styles.root)}
      style={
        {
          '--annotation-viewer-width': `${width ?? 512}px`,
          '--annotation-viewer-height': `${height ?? 512}px`
        } as CSSProperties
      }
    >
      <ImageViewer
        tool={tools[toolName] ?? tools.pager}
        composition={composition}
        initialStateSetter={initialStateSetter}
      />
      ;
    </div>
  );
};
