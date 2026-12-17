import React, { type FC, useEffect, useLayoutEffect, useState } from 'react';
import type * as mr from 'multi-integer-range';
import * as rs from '@utrad-ical/circus-rs';
import { useVolumeLoaders } from '@utrad-ical/circus-ui-kit';
import Alert from '#components/Alert.tsx';
import Icon from '#components/Icon.tsx';
import ImageViewer, {
  createViewerScrollbar,
  setOrthogonalOrientation
} from '#components/ImageViewer.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import Button from '#components/Button.tsx';
import Select from '#components/Select.tsx';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './SeriesDetail.module.css';

const tools = [
  ['pager', 'Page'],
  ['zoom', 'Zoom'],
  ['hand', 'Hand'],
  ['window', 'Window']
] as const;

const planes = [
  { name: 'axial', label: 'Axial', axis: 2 },
  { name: 'sagittal', label: 'Sagittal', axis: 0 },
  { name: 'coronal', label: 'Coronal', axis: 1 }
] as const;

function currentPlane(state?: rs.MprViewState | rs.TwoDimensionalViewState) {
  if (state?.type !== 'mpr') return planes[0];
  const orientation = rs.detectOrthogonalSection(state.section);
  return planes.find(plane => plane.name === orientation) ?? planes[0];
}

function fit(viewer: rs.Viewer) {
  const state = viewer.getLatestState();
  const source = viewer.getComposition()?.imageSource;
  if (!state || (state.type !== 'mpr' && state.type !== '2d')) return;
  if (
    !(source instanceof rs.MprImageSource) &&
    !(source instanceof rs.TwoDimensionalImageSource)
  )
    return;
  const { name, axis } = currentPlane(state);
  const section = rs.createOrthogonalMprSection(
    viewer.getResolution(),
    source.mmDim(),
    name,
    state.type === 'mpr' ? state.section.origin[axis] : state.imageNumber
  );
  viewer.setState(
    state.type === 'mpr'
      ? { ...state, section }
      : rs.sectionTo2dViewState(state, section)
  );
}

type PreviewProps = {
  seriesUid: string;
  expanded: boolean;
  onToggleExpanded: () => void;
};

const SeriesPreview: FC<PreviewProps & { ranges: mr.MIR }> = props => {
  const { ranges, ...preview } = props;
  const [index, setIndex] = useState(0);
  const range = ranges[index];
  if (!range) return null;
  return (
    <div className={styles.preview}>
      {ranges.length > 1 && (
        <div className={styles.range}>
          Preview range
          <Select
            size="small"
            numericalValue
            value={index}
            onChange={setIndex}
            options={Object.fromEntries(
              ranges.map(([start, end], i) => [
                i,
                start === end
                  ? `#${start} (1 image)`
                  : `#${start}–${end} (${end - start + 1} images)`
              ])
            )}
          />
        </div>
      )}
      <RangePreview key={index} range={range} {...preview} />
    </div>
  );
};

const RangePreview: FC<PreviewProps & { range: mr.Range }> = props => {
  const { seriesUid, expanded, onToggleExpanded, range } = props;
  const [start, end] = range;
  const entries = [
    {
      seriesUid,
      partialVolumeDescriptor: { start, end, delta: 1 },
      estimateWindowType: 'center' as const
    }
  ];
  const [volumeLoader] = useVolumeLoaders(entries, 'worker') ?? [];
  const [preview, setPreview] = useState<{
    composition: rs.Composition;
    meta: rs.DicomVolumeMetadata;
  }>();
  const { composition, meta } = preview ?? {};
  const [volumeError, setVolumeError] = useState<string>();
  const [viewer, setViewer] = useState<rs.Viewer>();
  const [tool, setTool] = useState<(typeof tools)[number][0]>('pager');
  const [state, setState] = useState<
    rs.MprViewState | rs.TwoDimensionalViewState
  >();
  const { scrollBarsInfo } = useLoginUser().preferences;

  useEffect(() => {
    if (!volumeLoader) return;

    const abortController = new AbortController();

    let composition: rs.Composition | undefined = undefined;
    setVolumeError(undefined);
    (async () => {
      const meta = await volumeLoader.loadMeta();
      if (abortController.signal.aborted) return;

      const src =
        meta.mode === '2d'
          ? new rs.TwoDimensionalImageSource({
              volumeLoader,
              maxCacheSize: 10
            })
          : new rs.WebGlRawVolumeMprImageSource({ volumeLoader });

      await src.ready();
      if (abortController.signal.aborted) {
        src.dispose();
        return;
      }
      composition = new rs.Composition(src);
      setPreview({ composition, meta });
    })().catch(err => {
      // The message from the image server can be shown to the user
      if (!abortController.signal.aborted) setVolumeError(err.message);
    });

    return () => {
      abortController.abort();
      if (composition) composition.dispose();
    };
  }, [volumeLoader]);

  useEffect(() => {
    if (!composition || !viewer) return;
    const scrollbar = createViewerScrollbar(viewer, scrollBarsInfo);
    if (!scrollbar) return;
    composition.addAnnotation(scrollbar);
    composition.annotationUpdated();
    return () => composition.removeAnnotation(scrollbar);
  }, [composition, viewer, scrollBarsInfo]);

  useLayoutEffect(() => {
    if (!viewer) return;
    // Fit against the new layout before the resize observer fires.
    viewer.handleResize();
    fit(viewer);
  }, [expanded, viewer]);

  const { name, label, axis } = currentPlane(state);
  const imageIndex =
    state?.type === 'mpr' && meta
      ? Math.floor(state.section.origin[axis] / meta.voxelSize[axis])
      : state?.type === '2d'
        ? state.imageNumber
        : undefined;
  const toggleLabel = expanded ? 'Restore preview size' : 'Expand preview';

  return (
    <>
      <div className={styles.toolbar} role="group" aria-label="Image controls">
        {tools.map(([name, label]) => (
          <Button
            key={name}
            title={label}
            icon={'circus-' + name}
            variant={tool === name ? 'primary' : 'default'}
            pressed={tool === name}
            disabled={!state || (name === 'window' && !state.window)}
            onClick={() => setTool(name)}
          />
        ))}
        <Button
          icon="material-frame_reload"
          title="Fit"
          disabled={!state}
          onClick={() => viewer && fit(viewer)}
        />
        {state?.type === 'mpr' && viewer && (
          <div className={styles.planes} role="group" aria-label="MPR">
            {planes.map(plane => (
              <Button
                key={plane.name}
                title={plane.label}
                icon={'circus-orientation-' + plane.name}
                variant={name === plane.name ? 'primary' : 'default'}
                pressed={name === plane.name}
                onClick={() => {
                  const next = setOrthogonalOrientation(plane.name)(
                    viewer,
                    state
                  );
                  if (next) viewer.setState(next);
                }}
              />
            ))}
          </div>
        )}
        <Button
          title={toggleLabel}
          icon={expanded ? 'material-close_fullscreen' : 'material-fit_screen'}
          pressed={expanded}
          onClick={onToggleExpanded}
        />
      </div>
      <div className={styles.stage}>
        <ImageViewer
          id="series-detail"
          className={styles.viewer}
          composition={composition}
          tool={rs.toolFactory(tool)}
          onCreateViewer={setViewer}
          onImageError={message => {
            setState(undefined);
            setVolumeError(message);
          }}
          onViewStateChange={viewer => {
            const state = viewer.getState();
            if (state?.type === 'mpr' || state?.type === '2d') setState(state);
          }}
        />
        {volumeError ? (
          <Alert variant="danger" className={styles.previewError}>
            <Icon icon="material-warning" />{' '}
            <strong>Preview unavailable</strong>
            <div>{volumeError}</div>
          </Alert>
        ) : (
          !composition && <LoadingIndicator />
        )}
      </div>
      <div className={styles.readout}>
        {imageIndex !== undefined && (
          <>
            <span>
              {state?.type === 'mpr' ? label : '2D'} ·{' '}
              {name === 'axial' ? 'Image' : 'Slice'} <b>{imageIndex + 1}</b> /{' '}
              {meta?.voxelCount[axis]}
            </span>
            {name === 'axial' && start !== 1 && (
              <span>Instance {start + imageIndex}</span>
            )}
            {state?.window && (
              <span>
                W <b>{state.window.width}</b> &ensp; L{' '}
                <b>{state.window.level}</b>
              </span>
            )}
          </>
        )}
      </div>
    </>
  );
};

export default SeriesPreview;
