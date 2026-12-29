import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import type {
  PartialVolumeDescriptor,
  Viewer,
  DicomVolumeMetadata,
  ProgressEventListener
} from '@utrad-ical/circus-rs';
import * as rs from '@utrad-ical/circus-rs';
import {
  Composition,
  sectionFrom2dViewState,
  sectionTo2dViewState
} from '@utrad-ical/circus-rs';
import { useVolumeLoaders } from '@utrad-ical/circus-ui-kit';
import classNames from 'classnames';
import Collapser from '#components/Collapser.tsx';
import Icon from '#components/Icon.tsx';
import {
  createStateChanger,
  createViewerScrollbar
} from '#components/ImageViewer.tsx';
import JsonSchemaEditor from '#components/JsonSchemaEditor.tsx';
import { produce } from 'immer';
import { debounce } from 'lodash-es';
import useToolbar from '#pages/case-detail/useToolbar.ts';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import type { Project } from '@utrad-ical/circus-api-schema';
import type { Series } from '@utrad-ical/circus-api-schema';
import isTouchDevice from '#utils/isTouchDevice.ts';
import useEffectEvent from '#utils/useEffectEvent.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { usePreferenceEditor } from '#utils/usePreferenceEditor.ts';
import Dialog from '#components/Dialog.tsx';
import { alert } from '#components/dialogs.tsx';
import { seriesQuery } from '../../queries.ts';
import { queryClient } from '../../queryClient.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import * as c from './caseStore.ts';
import type { InternalLabel, InternalLabelDataOf } from './labelData.ts';
import {
  buildAnnotation,
  labelTypes,
  setRecommendedDisplay
} from './labelData.ts';
import LabelMenu from './LabelMenu.tsx';
import LabelSelector from './LabelSelector.tsx';
import type {
  EditingData,
  EditingDataLayoutInitializer,
  EditingDataUpdater,
  SeriesEntryWithLabels
} from './revisionData.ts';
import SeriesSelectorDialog from './SeriesSelectorDialog.tsx';
import SideContainer from './SideContainer.tsx';
import type { ViewOptions } from './ToolBar.tsx';
import ToolBar, { zDimmedThresholdOptions } from './ToolBar.tsx';
import ViewerGrid from './ViewerGrid.tsx';
import type { ChangeWindow } from './ViewWindowEditor.tsx';
import styles from './RevisionEditor.module.css';

const useCompositions = (
  series: {
    seriesUid: string;
    partialVolumeDescriptor: PartialVolumeDescriptor;
  }[]
) => {
  // Progress updates must not rebuild annotations during a drag.
  const [compositions, setCompositions] = useState<
    {
      metadata?: DicomVolumeMetadata;
      composition?: Composition;
      onImageError?: (message: string) => void;
    }[]
  >(() => series.map(() => ({})));
  const [loading, setLoading] = useState<
    { progress: number; error?: string }[]
  >(() => series.map(() => ({ progress: 0 })));

  const volumeLoaders = useVolumeLoaders(series, 'worker');

  useEffect(() => {
    if (!volumeLoaders) return;
    const abortController = new AbortController();

    series.forEach(async ({}, volId) => {
      const volumeLoader = volumeLoaders[volId];

      if (!volumeLoader) return;

      const reportError = (err: unknown) => {
        if (abortController.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        setLoading(prev =>
          produce(prev, draft => {
            draft[volId].error = message;
          })
        );
      };

      try {
        const metadata = await volumeLoader.loadMeta();
        if (abortController.signal.aborted) return;

        const src = (() => {
          switch (metadata.mode) {
            case '2d':
              return new rs.TwoDimensionalImageSource({
                volumeLoader,
                maxCacheSize: 10
              });
            default:
              return new rs.WebGlRawVolumeMprImageSource({ volumeLoader });
          }
        })();

        await src.ready();
        if (abortController.signal.aborted) {
          src.dispose();
          return;
        }
        const composition = new Composition(src);
        abortController.signal.addEventListener('abort', () =>
          composition.dispose()
        );

        setCompositions(prev => [
          ...prev.slice(0, volId),
          { metadata, composition, onImageError: reportError },
          ...prev.slice(volId + 1)
        ]);

        const progressListener: ProgressEventListener = event => {
          const { finished, total } = event.detail;
          setLoading(prev =>
            produce(prev, draft => {
              draft[volId].progress = (finished || 0) / (total || 1);
            })
          );
        };

        volumeLoader.loadController?.addEventListener(
          'progress',
          progressListener,
          { signal: abortController.signal }
        );

        // Track transfers even for series not shown in the current grid.
        await src.loaded();
        if (abortController.signal.aborted) return;

        setLoading(prev =>
          produce(prev, draft => {
            draft[volId].progress = 1;
          })
        );
      } catch (err) {
        reportError(err);
      }
    });

    return () => abortController.abort();
  }, [series, volumeLoaders]);

  useEffect(() => {
    setCompositions(series.map(() => ({})));
    setLoading(series.map(() => ({ progress: 0 })));
  }, [series]);

  return { compositions, loading };
};

const RevisionEditor: React.FC<{
  readOnly: boolean;
  canChangeSeries: boolean;
  editingData: EditingData;
  initEditingDataLayout: EditingDataLayoutInitializer;
  updateEditingData: EditingDataUpdater;
  caseDispatch: React.Dispatch<c.CaseDetailAction>;
  seriesData: { [seriesUid: string]: Series };
  projectData: Project;
  refreshCounter: number;
  busy: boolean;
}> = props => {
  const {
    readOnly,
    canChangeSeries,
    editingData,
    initEditingDataLayout,
    updateEditingData,
    caseDispatch,
    seriesData,
    projectData,
    refreshCounter,
    busy
  } = props;
  const [viewers, setViewers] = useState<Record<string, Viewer>>({});

  const viewWindows = useRef<rs.ViewWindow[]>([]);
  const [currentWindow, setCurrentWindow] = useState<rs.ViewWindow>({
    level: 0,
    width: 0
  });

  const [touchDevice] = useState(() => isTouchDevice());
  const stateChanger = useMemo(
    () => createStateChanger<rs.MprViewState | rs.TwoDimensionalViewState>(),
    []
  );
  const [seriesDialogOpen, setSeriesDialogOpen] = useState(false);

  const { value: preferences, change } = usePreferenceEditor(
    useLoginUser().preferences
  );
  const viewOptions = useMemo<ViewOptions>(
    () => ({
      showReferenceLine: preferences.referenceLine ?? false,
      scrollbar: preferences.scrollBarsInfo?.visibility
        ? preferences.scrollBarsInfo
        : { visibility: 'none', size: 'small', position: 'right' },
      interpolationMode: preferences.interpolationMode ?? 'nearestNeighbor',
      windowPropagationScope: preferences.windowPropagationScope ?? 'all'
    }),
    [preferences]
  );

  const modifierKeyBehaviors = useMemo(
    () => ({
      lockMaintainAspectRatio: preferences.maintainAspectRatio ?? false,
      lockFixCenterOfGravity: preferences.fixCenterOfGravity ?? false
    }),
    [preferences.maintainAspectRatio, preferences.fixCenterOfGravity]
  );

  const planeFigureOption = useMemo(
    () => ({
      zDimmedThreshold:
        zDimmedThresholdOptions.find(
          option => option.key === preferences.dimmedOutlineFor2DLabels
        )?.value ?? 3
    }),
    [preferences.dimmedOutlineFor2DLabels]
  );

  // Keeps track of stable seriesUid-PVD pairs to avoid frequent comp changes
  const [allSeries, setAllSeries] = useState<
    {
      seriesUid: string;
      partialVolumeDescriptor: PartialVolumeDescriptor;
    }[]
  >(editingData.revision.series);
  useEffect(() => {
    const series = editingData.revision.series;
    if (
      series.some(
        (s, i) =>
          s.seriesUid !== allSeries[i]?.seriesUid ||
          s.partialVolumeDescriptor !== allSeries[i]?.partialVolumeDescriptor
      )
    ) {
      setAllSeries(
        series.map(({ seriesUid, partialVolumeDescriptor }) => ({
          seriesUid,
          partialVolumeDescriptor
        }))
      );
    }
  }, [allSeries, editingData.revision.series]);

  const activeSeries =
    editingData.revision.series[editingData.activeSeriesIndex];

  const { compositions, loading } = useCompositions(allSeries);

  const metaLoadedAll = compositions.every(comp => !!comp.metadata);
  const metadata = compositions.map(entry => entry.metadata);

  const volumeLoadingProgresses = loading.map(entry => entry.progress);
  const volumeLoadingErrors = loading.map(entry => entry.error);
  const activeSeriesMetadata =
    compositions[editingData.activeSeriesIndex].metadata;

  const windowEnabled = !(
    metaLoadedAll &&
    compositions.every(comp => comp.metadata!.pixelFormat === 'rgba8')
  );

  const layoutEnabled = !(metaLoadedAll && activeSeriesMetadata!.mode !== '3d');

  const layoutInitialized = !!(
    Object.keys(editingData.layout.positions).length > 0 &&
    editingData.layoutItems.length > 0 &&
    editingData.activeLayoutKey
  );

  useEffect(() => {
    if (!activeSeriesMetadata || layoutInitialized) return;
    initEditingDataLayout(d => {
      if (
        Object.keys(d.layout.positions).length > 0 &&
        d.layoutItems.length > 0 &&
        d.activeLayoutKey
      )
        return;
      const layoutKind = activeSeriesMetadata.mode !== '3d' ? '2d' : 'twoByTwo';
      const [layoutItems, layout] = c.performLayout(
        layoutKind,
        editingData.activeSeriesIndex
      );
      d.layout = layout;
      d.layoutItems = layoutItems;
      d.activeLayoutKey = layoutItems.length > 0 ? layoutItems[0].key : null;
    });
  }, [
    layoutInitialized,
    activeSeriesMetadata,
    editingData,
    initEditingDataLayout
  ]);

  const { revision, activeLabelIndex } = editingData;

  const activeLabel = activeSeries.labels[activeLabelIndex];

  const [
    activeTool,
    { activeToolName, toolOptions },
    { setActiveTool, setToolOption }
  ] = useToolbar();
  const [editorEnabled, setEditorEnabled] = useState<boolean>(false);
  const toolNameAtEditorDisabledRef = useRef<string>();
  const activeToolIsEditor = [
    'brush',
    'eraser',
    'bucket',
    'bucketEraser',
    'wand',
    'wandEraser'
  ].some(t => t === activeToolName);
  const canEditVoxels = !readOnly && activeLabel?.type === 'voxel';
  useEffect(() => {
    if (!editorEnabled && canEditVoxels) {
      setEditorEnabled(true);
      if (toolNameAtEditorDisabledRef.current) {
        setActiveTool(toolNameAtEditorDisabledRef.current);
        toolNameAtEditorDisabledRef.current = undefined;
      }
    } else if (editorEnabled && !canEditVoxels) {
      if (activeToolIsEditor) {
        toolNameAtEditorDisabledRef.current = activeToolName;
        setActiveTool('pager');
      }
      setEditorEnabled(false);
    }
  }, [
    canEditVoxels,
    activeToolIsEditor,
    editorEnabled,
    activeToolName,
    setActiveTool
  ]);

  const voxelDisabledReason = readOnly
    ? 'This case is read-only.'
    : canEditVoxels
      ? undefined
      : 'Select a voxel label to use this tool.';
  const volume = loading[editingData.activeSeriesIndex];
  const wandDisabledReason =
    voxelDisabledReason ??
    (volume?.error
      ? 'Volume unavailable.'
      : volume?.progress === 1
        ? undefined
        : `Loading volume… ${Math.floor((volume?.progress ?? 0) * 100)}%`);
  // ImageViewer defaults to Pager while the selected Wand is unavailable.
  const [paging, setPaging] = useState(false);
  const suspendWand =
    activeTool instanceof rs.WandTool && (!!wandDisabledReason || paging);
  const showPager = suspendWand || (readOnly && activeToolIsEditor);

  const handleChangeLayoutKind = (kind: c.LayoutKind) => {
    updateEditingData(d => {
      const [layoutItems, layout] = c.performLayout(
        kind,
        editingData.activeSeriesIndex
      );
      d.layoutItems = layoutItems;
      d.layout = layout;
      d.activeLayoutKey = layoutItems[0].key;
    });
  };

  const multipleSeriesShown = useMemo(() => {
    const seriesIndexes = Object.keys(editingData.layout.positions).map(
      key => editingData.layoutItems.find(item => item.key === key)!.seriesIndex
    );
    return new Set(seriesIndexes).size > 1;
  }, [editingData.layout, editingData.layoutItems]);

  const handleAnnotationChange = useEffectEvent(
    (
      annotation:
        | rs.VoxelCloud
        | rs.SolidFigure
        | rs.PlaneFigure
        | rs.Point
        | rs.Ruler
    ) => {
      if (readOnly) return;
      const { revision } = editingData;
      const seriesIndex = revision.series.findIndex(
        s => s.labels.findIndex(v => v.temporaryKey === annotation.id) >= 0
      );
      const activeImageSource =
        compositions[editingData.activeSeriesIndex].composition?.imageSource;
      if (
        activeImageSource instanceof rs.TwoDimensionalImageSource &&
        (annotation instanceof rs.VoxelCloud ||
          annotation instanceof rs.SolidFigure)
      ) {
        alert('Unsupported image source.');
        return;
      }

      const labelIndex = revision.series[seriesIndex].labels.findIndex(
        v => v.temporaryKey === annotation.id
      );

      const newLabel = () => {
        const label = revision.series[seriesIndex].labels[labelIndex];
        if (annotation instanceof rs.VoxelCloud) {
          return produce(label, (l: InternalLabelDataOf<'voxel'>) => {
            l.data.mask = annotation.clone();
            delete l.data.saved;
          });
        } else if (
          annotation instanceof rs.SolidFigure &&
          annotation.validate()
        ) {
          return produce(
            label,
            (l: InternalLabelDataOf<'ellipsoid' | 'cuboid'>) => {
              l.data.min = annotation.min!;
              l.data.max = annotation.max!;
            }
          );
        } else if (
          annotation instanceof rs.PlaneFigure &&
          annotation.validate()
        ) {
          return produce(
            label,
            (l: InternalLabelDataOf<'rectangle' | 'ellipse'>) => {
              l.data.min = annotation.min!;
              l.data.max = annotation.max!;
              l.data.z = annotation.z as number;
            }
          );
        } else if (annotation instanceof rs.Point && annotation.validate()) {
          return produce(label, (l: InternalLabelDataOf<'point'>) => {
            l.data.location = annotation.location!;
          });
        } else if (annotation instanceof rs.Ruler && annotation.validate()) {
          return produce(label, (l: InternalLabelDataOf<'ruler'>) => {
            l.data.section = annotation.section!;
            l.data.start = annotation.start!;
            l.data.end = annotation.end!;
            l.data.labelPosition = annotation.labelPosition;
          });
        } else {
          return label;
        }
      };

      updateEditingData(d => {
        d.revision.series[seriesIndex].labels[labelIndex] = newLabel();
      });
    }
  );

  const orientationColor = (id: string) => {
    const orientationColors: { [index: string]: string } = {
      axial: '#8888ff',
      sagittal: '#ff6666',
      coronal: '#88ff88',
      oblique: '#ffff88'
    };
    return orientationColors[id.replace(/one-/, '')];
  };

  useEffect(() => {
    const { revision, activeSeriesIndex, activeLabelIndex, allLabelsHidden } =
      editingData;
    // wait until composition is synced
    if (compositions.length !== revision.series.length) return;
    const viewerId = editingData.activeLayoutKey;
    const viewState =
      viewerId && viewerId in viewers && viewers[viewerId].getState();
    viewState &&
      'window' in viewState &&
      viewState.window &&
      setCurrentWindow(viewState.window);
    const listenerController = new AbortController();
    compositions.forEach((entry, seriesIndex) => {
      const composition = entry.composition;
      if (!composition) return;

      composition.addEventListener(
        'annotationChange',
        event => {
          const annotation = event.detail;
          if (
            annotation instanceof rs.VoxelCloud ||
            annotation instanceof rs.SolidFigure ||
            annotation instanceof rs.PlaneFigure ||
            annotation instanceof rs.Point ||
            annotation instanceof rs.Ruler
          ) {
            handleAnnotationChange(annotation);
          }
        },
        { signal: listenerController.signal }
      );

      const activeLabel =
        revision.series[activeSeriesIndex].labels[activeLabelIndex];
      const series = revision.series[seriesIndex];

      composition.annotations.forEach(antn => {
        if (antn instanceof rs.ReferenceLine) antn.dispose();
      });
      composition.removeAllAnnotations();

      series.labels.forEach((label: InternalLabel) => {
        const isActive = activeLabel && label === activeLabel;
        if (label.hidden || allLabelsHidden) return;
        composition.addAnnotation(
          buildAnnotation(
            label,
            {
              color: label.data.color ?? '#ff0000',
              alpha: label.data.alpha ?? 1
            },
            isActive,
            !readOnly
          )
        );
      });

      if (viewOptions.showReferenceLine) {
        const layoutItems = editingData.layoutItems;
        Object.keys(viewers)
          .filter(key => {
            const item = layoutItems.find(item => item.key === key);
            return item && item.seriesIndex === seriesIndex;
          })
          .forEach(key => {
            const item = layoutItems.find(item => item.key === key);
            composition.addAnnotation(
              new rs.ReferenceLine(viewers[key], {
                color: orientationColor(item!.orientation)
              })
            );
          });
      }

      for (const viewer of Object.values(viewers)) {
        const scrollbar = createViewerScrollbar(viewer, viewOptions.scrollbar);
        if (scrollbar) composition.addAnnotation(scrollbar);
      }

      composition.annotations.forEach(antn => {
        if (
          antn instanceof rs.Cuboid ||
          antn instanceof rs.Ellipsoid ||
          antn instanceof rs.PlaneFigure
        ) {
          antn.lockMaintainAspectRatio =
            modifierKeyBehaviors.lockMaintainAspectRatio;
          antn.lockFixCenterOfGravity =
            modifierKeyBehaviors.lockFixCenterOfGravity;
        }
        if (antn instanceof rs.PlaneFigure) {
          antn.zDimmedThreshold = planeFigureOption.zDimmedThreshold;
        }
      });

      composition.annotationUpdated();
    });
    return () => listenerController.abort();
  }, [
    compositions,
    editingData,
    readOnly,
    viewOptions.showReferenceLine,
    viewOptions.scrollbar,
    modifierKeyBehaviors,
    planeFigureOption,
    touchDevice,
    viewers
  ]);

  useEffect(() => {
    stateChanger(viewState => {
      switch (viewState.type) {
        case '2d': {
          return {
            ...viewState,
            interpolationMode: viewOptions.interpolationMode ?? 'none'
          } as rs.TwoDimensionalViewState;
        }
        case 'mpr':
        default:
          return {
            ...viewState,
            interpolationMode:
              viewOptions.interpolationMode ?? 'nearestNeighbor'
          } as rs.MprViewState;
      }
    });
  }, [stateChanger, viewOptions.interpolationMode]);

  const labelAttributesChange = (value: any) => {
    const { activeSeriesIndex, activeLabelIndex } = editingData;
    updateEditingData(d => {
      d.revision.series[activeSeriesIndex].labels[activeLabelIndex].attributes =
        value;
    }, `Change label attributes: ${activeLabel.temporaryKey}`);
  };

  const caseAttributesChange = (value: any) => {
    updateEditingData(d => {
      d.revision.attributes = value;
    }, 'Change case attributes');
  };

  const handleModifySeries = () => {
    setSeriesDialogOpen(true);
  };

  const handleSeriesDialogResolve = async (
    result: SeriesEntryWithLabels[] | null
  ) => {
    if (busy || !canChangeSeries) return;
    const activeSeriesIndex = 0;
    const activeSeriesMetadata = metadata[activeSeriesIndex];
    if (!activeSeriesMetadata) return;
    const layoutKind = activeSeriesMetadata.mode !== '3d' ? '2d' : 'twoByTwo';
    setSeriesDialogOpen(false);
    if (result === null) return; // dialog cancelled
    const seriesUids = Array.from(
      new Set(result.map((s: any) => s.seriesUid)).values()
    ) as string[];
    const targetSeriesUids = seriesUids.filter(uid => !(uid in seriesData));

    if (0 < targetSeriesUids.length) {
      let newSeriesData: Record<string, Series>;
      try {
        newSeriesData = Object.fromEntries(
          await Promise.all(
            targetSeriesUids.map(async seriesUid => [
              seriesUid,
              await queryClient.fetchQuery(seriesQuery(seriesUid))
            ])
          )
        );
      } catch (err: any) {
        await alert('Error: ' + err.message);
        return;
      }
      caseDispatch(
        c.updateSeriesData({
          seriesData: { ...seriesData, ...newSeriesData }
        })
      );
    }
    updateEditingData(d => {
      d.revision.series = result;
      d.activeSeriesIndex = activeSeriesIndex;
      d.activeLabelIndex =
        d.revision.series[activeSeriesIndex].labels.length > 0 ? 0 : -1;
      const [layoutItems, layout] = c.performLayout(
        layoutKind,
        activeSeriesIndex
      );
      d.layoutItems = layoutItems;
      d.layout = layout;
      d.activeLayoutKey = layoutItems[0].key;
    });
  };

  const handleMagnify = useCallback(
    (magnitude: number) =>
      stateChanger(state => {
        switch (state.type) {
          case '2d': {
            const prevSection = sectionFrom2dViewState(state);
            const section = rs.scaleSectionFromCenter(
              prevSection,
              1 / magnitude
            );
            return { ...sectionTo2dViewState(state, section) };
          }
          case 'mpr': {
            const prevSection = state.section;
            const section = rs.scaleSectionFromCenter(
              prevSection,
              1 / magnitude
            );
            return { ...state, section };
          }
          default: {
            throw new Error('Unsupported view state.');
          }
        }
      }),
    [stateChanger]
  );

  const handleCreateViewer = useCallback(
    (viewer: Viewer, id?: string | number) => {
      setViewers(prev => ({ ...prev, [id!]: viewer }));
    },
    []
  );

  const handleDestroyViewer = useCallback((viewer: Viewer) => {
    setViewers(prev => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (next[key] === viewer) delete next[key];
      }
      return next;
    });
  }, []);

  const handleReveal = () => {
    setRecommendedDisplay(
      compositions[editingData.activeSeriesIndex].composition!,
      Object.values(viewers),
      activeLabel
    );
  };

  const propagateWindowState = useMemo(
    () =>
      debounce(
        (
          viewer: Viewer,
          id: string,
          windowPropagationScope: NonNullable<
            UserPreferences['windowPropagationScope']
          >
        ) => {
          if (windowPropagationScope === 'viewer') return;
          const viewState = viewer.getState();
          if (!viewState) return;
          const window =
            viewState.type === 'mpr' || viewState.type === '2d'
              ? viewState.window
              : undefined;
          const seriesIndex = editingData.layoutItems.find(
            item => item.key === id
          )!.seriesIndex;
          const targetKeys =
            windowPropagationScope === 'series'
              ? editingData.layoutItems
                  .filter(item => item.seriesIndex === seriesIndex)
                  .map(item => item.key)
              : editingData.layoutItems.map(item => item.key);
          stateChanger((state, viewer, id) => {
            if (targetKeys.indexOf(id as string) < 0) return state;
            if (!state.window) return state;
            if (!window) return state;
            if (
              state.window.width !== window.width ||
              state.window.level !== window.level
            ) {
              return { ...state, window };
            }
            return state;
          });
        },
        500
      ),
    [stateChanger, editingData.layoutItems]
  );

  // Store only the window, so cancelling a preview preserves any other view changes.
  const originalWindows = useRef(new Map<Viewer, rs.ViewWindow | undefined>());
  const restoreWindow = useCallback(
    (state: rs.MprViewState | rs.TwoDimensionalViewState, viewer: Viewer) => {
      const originals = originalWindows.current;
      if (!originals.has(viewer)) return state;
      const window = originals.get(viewer);
      originals.delete(viewer);
      if (window) return { ...state, window };
      return state.type === '2d' ? { ...state, window: undefined } : state;
    },
    []
  );
  const dismissWindow = useCallback(
    (restore: boolean) => {
      if (!originalWindows.current.size) return;
      if (restore) stateChanger(restoreWindow);
      originalWindows.current.clear();
    },
    [restoreWindow, stateChanger]
  );

  const handleApplyWindow = useCallback<ChangeWindow>(
    (window, scope, preview = false) => {
      propagateWindowState.cancel();
      const originals = originalWindows.current;
      const { activeLayoutKey, activeSeriesIndex, layoutItems } = editingData;
      stateChanger((state, viewer, id) => {
        const target =
          scope === 'viewer'
            ? id === activeLayoutKey
            : scope === 'series'
              ? layoutItems.some(
                  item =>
                    item.key === id && item.seriesIndex === activeSeriesIndex
                )
              : true;
        if (!target) return restoreWindow(state, viewer);
        if (preview && !originals.has(viewer))
          originals.set(viewer, state.window);
        return { ...state, window };
      });
      if (!preview) originals.clear();
    },
    [editingData, propagateWindowState, restoreWindow, stateChanger]
  );

  const handleViewStateChange = useCallback(
    (viewer: Viewer, id?: string | number) => {
      if (!editingData.layoutItems || editingData.activeLayoutKey !== id)
        return;
      const seriesIndex = editingData.layoutItems.find(
        item => item.key === id
      )!.seriesIndex;
      const viewState = viewer.getState();
      if (!viewState) return;
      if (viewState.type !== 'mpr' && viewState.type !== '2d') return;
      const window = viewState.window;
      if (!window) return;
      setCurrentWindow(window);

      activeToolName === 'window' &&
        window.level !== viewWindows.current[seriesIndex].level &&
        window.width !== viewWindows.current[seriesIndex].width &&
        viewer.getDraggingState() &&
        propagateWindowState(
          viewer,
          id as string,
          viewOptions.windowPropagationScope ?? 'all'
        );
      viewWindows.current[seriesIndex] = window;
    },
    [
      propagateWindowState,
      editingData.layoutItems,
      viewOptions.windowPropagationScope,
      editingData.activeLayoutKey,
      activeToolName
    ]
  );

  const holdPager = (event: React.MouseEvent | React.TouchEvent) => {
    if (suspendWand && event.target instanceof HTMLCanvasElement) {
      setPaging(true);
    }
  };

  useEffect(() => {
    if (!paging) return;
    // Let Pager finish the drag and release pointer lock before restoring Wand.
    const controller = new AbortController();
    const finish = () => requestAnimationFrame(() => setPaging(false));
    for (const type of ['mouseup', 'touchend', 'touchcancel', 'blur']) {
      window.addEventListener(type, finish, {
        capture: type !== 'blur',
        signal: controller.signal
      });
    }
    return () => controller.abort();
  }, [paging]);

  const handleChangeActiveLayoutKey = (id?: string | number) => {
    if (!id || editingData.activeLayoutKey === id) return;
    const key = typeof id === 'string' ? id : editingData.layoutItems[id].key;
    const seriesIndex = editingData.layoutItems.find(
      item => item.key === key
    )!.seriesIndex;
    updateEditingData(d => {
      d.activeLayoutKey = key;
      if (d.activeSeriesIndex !== seriesIndex) {
        d.activeSeriesIndex = seriesIndex;
        d.activeLabelIndex =
          revision.series[seriesIndex].labels.length > 0 ? 0 : -1;
      }
    }, 'select active editor');
  };

  const getWindow = (metadata: DicomVolumeMetadata | undefined) => {
    if (!metadata) throw new Error('No metadata available.');
    const windowPriority = projectData.windowPriority || 'auto';
    const priorities = windowPriority.split(',');
    for (const type of priorities) {
      switch (type) {
        case 'auto': {
          const window = metadata.estimatedWindow;
          if (window) return window;
          break;
        }
        case 'dicom': {
          const window = metadata.dicomWindow;
          if (window) return window;
          break;
        }
        case 'preset': {
          const window =
            Array.isArray(projectData.windowPresets) &&
            projectData.windowPresets[0];
          if (window) return { level: window.level, width: window.width };
          break;
        }
      }
    }
    return undefined;
  };

  const initialStateSetter = (
    viewer: Viewer,
    viewState: rs.ViewState,
    id: string | number | undefined
  ): rs.MprViewState | rs.TwoDimensionalViewState => {
    const seriesIndex = editingData.layoutItems.find(
      item => item.key === id
    )!.seriesIndex;

    switch (viewState.type) {
      case 'mpr': {
        const src = viewer.getComposition()!.imageSource;
        if (!(src instanceof rs.MprImageSource))
          throw new Error('Unsupported image source.');

        const interpolationMode =
          viewOptions.interpolationMode ?? 'nearestNeighbor';

        if (viewWindows.current[seriesIndex]) {
          return {
            ...viewState,
            window: viewWindows.current[seriesIndex],
            interpolationMode
          };
        }

        const window = getWindow(src.metadata);
        if (window) {
          viewWindows.current[seriesIndex] = window;
          setCurrentWindow(window);
          return { ...viewState, window, interpolationMode };
        }

        return viewState; // do not update view state (should not happen)
      }
      case '2d': {
        const src = viewer.getComposition()!.imageSource;
        if (!(src instanceof rs.TwoDimensionalImageSource))
          throw new Error('Unsupported image source.');

        const interpolationMode =
          viewOptions.interpolationMode &&
          viewOptions.interpolationMode !== 'nearestNeighbor'
            ? 'bilinear'
            : 'none';

        if (viewWindows.current[seriesIndex]) {
          return {
            ...viewState,
            window: viewWindows.current[seriesIndex],
            interpolationMode
          };
        }

        const window = getWindow(src.metadata);
        if (window) {
          viewWindows.current[seriesIndex] = window;
          setCurrentWindow(window);
          return { ...viewState, window, interpolationMode };
        }
        return viewState; // do not update view state
      }
      default: {
        throw new Error('Unsupported view state.');
      }
    }
  };

  if (!activeSeries) return null;

  return (
    <div
      className={classNames(styles.revisionEditor, {
        [styles.busy]: busy
      })}
    >
      <SideContainer>
        <Collapser title="Series / Labels" noPadding>
          <LabelMenu
            allowedLabelTypes={projectData.allowedLabelTypes}
            readOnly={readOnly}
            editingData={editingData}
            onReveal={handleReveal}
            updateEditingData={updateEditingData}
            caseDispatch={caseDispatch}
            viewers={viewers}
            disabled={busy}
            metadata={metadata}
          />
          <LabelSelector
            allowedLabelTypes={projectData.allowedLabelTypes}
            readOnly={readOnly}
            seriesData={seriesData}
            volumeLoadingProgresses={volumeLoadingProgresses}
            volumeLoadingErrors={volumeLoadingErrors}
            editingData={editingData}
            updateEditingData={updateEditingData}
            disabled={busy}
            multipleSeriesShown={multipleSeriesShown}
            metadata={metadata}
          />
          {canChangeSeries && (
            <div className={styles.addSeriesPane}>
              <Button
                size="xsmall"
                icon="material-add"
                onClick={handleModifySeries}
                disabled={busy}
              >
                Add series
              </Button>
            </div>
          )}

          {activeLabel &&
            Object.keys(projectData.labelAttributesSchema.properties || {})
              .length > 0 && (
              <div className={styles.labelAttributes}>
                <b>Attributes for</b>:{' '}
                <Icon icon={labelTypes[activeLabel.type].icon} />{' '}
                <span className={styles.labelName}>{activeLabel.name}</span>
                <JsonSchemaEditor
                  key={activeLabel.temporaryKey + ':' + refreshCounter}
                  schema={projectData.labelAttributesSchema}
                  value={activeLabel.attributes || {}}
                  onChange={labelAttributesChange}
                  onValidate={valid =>
                    caseDispatch(
                      c.validateLabelAttributes({
                        key: activeLabel.temporaryKey,
                        valid
                      })
                    )
                  }
                  disabled={busy || readOnly}
                />
              </div>
            )}
        </Collapser>
        {Object.keys(projectData.caseAttributesSchema.properties || {}).length >
          0 && (
          <Collapser title="Case Attributes">
            <JsonSchemaEditor
              key={refreshCounter}
              schema={projectData.caseAttributesSchema}
              value={revision.attributes}
              onChange={caseAttributesChange}
              onValidate={valid =>
                caseDispatch(c.validateCaseAttributes(valid))
              }
              disabled={busy || readOnly}
            />
          </Collapser>
        )}
      </SideContainer>
      <div
        className={styles.main}
        onMouseDownCapture={holdPager}
        onTouchStartCapture={holdPager}
      >
        <ToolBar
          active={showPager ? 'pager' : activeToolName}
          onChangeTool={setActiveTool}
          toolOptions={toolOptions}
          setToolOption={setToolOption}
          viewOptions={viewOptions}
          onPreferenceChange={change}
          modifierKeyBehaviors={modifierKeyBehaviors}
          planeFigureOption={planeFigureOption}
          onChangeLayoutKind={handleChangeLayoutKind}
          voxelDisabledReason={voxelDisabledReason}
          wandDisabledReason={wandDisabledReason}
          windowEnabled={windowEnabled}
          windowPresets={projectData.windowPresets}
          currentWindow={currentWindow}
          onApplyWindow={handleApplyWindow}
          onDismissWindow={dismissWindow}
          onMagnify={handleMagnify}
          layoutEnabled={layoutEnabled}
          disabled={busy}
        />
        {volumeLoadingErrors.map(
          (message, index) =>
            message && (
              <Alert key={index} variant="danger" className={styles.imageError}>
                <Icon icon="material-warning" />{' '}
                <strong>Series #{index} unavailable</strong> · {message}
              </Alert>
            )
        )}
        {activeSeriesMetadata && (
          <ViewerGrid
            editingData={editingData}
            updateEditingData={updateEditingData}
            compositions={compositions}
            stateChanger={stateChanger}
            tool={showPager ? undefined : activeTool}
            onCreateViewer={handleCreateViewer}
            onDestroyViewer={handleDestroyViewer}
            initialStateSetter={initialStateSetter}
            onViewStateChange={handleViewStateChange}
            onMouseDown={handleChangeActiveLayoutKey}
            multipleSeriesShown={multipleSeriesShown}
          />
        )}
      </div>
      <Dialog
        open={canChangeSeries && seriesDialogOpen}
        dismissable={false}
        size="large"
      >
        <SeriesSelectorDialog
          onResolve={handleSeriesDialogResolve}
          initialValue={editingData.revision.series}
        />
      </Dialog>
    </div>
  );
};

export default RevisionEditor;
