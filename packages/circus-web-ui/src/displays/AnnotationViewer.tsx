import type { Annotation, MprViewState, Tool } from '@utrad-ical/circus-rs';
import {
  Composition,
  toolFactory,
  WebGlRawVolumeMprImageSource
} from '@utrad-ical/circus-rs';
import classnames from 'classnames';
import type { CSSProperties } from 'react';
import React, { useContext, useEffect, useRef, useState } from 'react';
import type { StateChangerFunc } from '@utrad-ical/circus-ui-kit';
import { ImageViewer } from '@utrad-ical/circus-ui-kit';
import { CsResultsContext } from '@utrad-ical/circus-ui-kit';
import { useVolumeLoaders } from '@utrad-ical/circus-ui-kit';
import styles from './AnnotationViewer.module.css';

type ToolName = 'pager' | 'zoom' | 'pan';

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
  annotations?: Annotation[];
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
    annotations.forEach(annotation => composition.addAnnotation(annotation));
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
