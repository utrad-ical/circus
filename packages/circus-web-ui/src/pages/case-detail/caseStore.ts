import { produce } from 'immer';
import type {
  PartialVolumeDescriptor,
  OrientationString,
  Section
} from '@utrad-ical/circus-rs';
import type { LayoutInfo } from '#components/gridLayout.ts';
import { layoutReducer } from '#components/gridLayout.ts';
import type { Project } from '@utrad-ical/circus-api-schema';
import type { Series } from '@utrad-ical/circus-api-schema';
import type { PatientInfo } from '@utrad-ical/circus-api-schema';
import type { CaseDetail, CaseRevision } from '@utrad-ical/circus-api-schema';
import type { EditingData, Revision } from './revisionData.ts';
import type { ViewerDef, ViewerMode } from './ViewerGrid.tsx';
export interface CaseDetailState {
  busy: boolean;
  caseData: CaseDetail | null;
  patientInfo?: PatientInfo;
  editingRevisionIndex: number;
  projectData?: Project;
  seriesData?: { [seriesUid: string]: Series };
  history: EditingData[];
  /**
   * Used to remember the type of the last operation and
   * coalesce similar history items.
   */
  historyTag?: string;
  currentHistoryIndex: number;
  /**
   * This counter is incremented for each redu/undo.
   * Used to "refresh" the two attributes editors.
   */
  refreshCounter: number;
  caseAttributesAreValid: boolean;
  /**
   * Holds the temporary keys of labels with invalid attributes.
   */
  labelsWithInvalidAttributes: string[];
}

const maxHistoryLength = 10;

export const current = (s: CaseDetailState) => s.history[s.currentHistoryIndex];

export const canUndo = (s: CaseDetailState) => s.currentHistoryIndex > 0;

export const canRedo = (s: CaseDetailState) =>
  s.currentHistoryIndex < s.history.length - 1;

export type LayoutKind = 'twoByTwo' | 'axial' | 'sagittal' | 'coronal' | '2d';

export const performLayout = (
  kind: LayoutKind,
  seriesIndex: number = 0
): [ViewerDef[], LayoutInfo] => {
  const layout: LayoutInfo = {
    columns: kind === 'twoByTwo' ? 2 : 1,
    rows: kind === 'twoByTwo' ? 2 : 1,
    positions: {}
  };

  const orientations = ((): OrientationString[] => {
    switch (kind) {
      case '2d':
        return ['axial'];
      case 'twoByTwo':
        return ['axial', 'sagittal', 'coronal', 'oblique'];
      default:
        return [kind];
    }
  })();

  let tmp = layout;
  const items: ViewerDef[] = [];
  const viewerMode = ((): ViewerMode => {
    switch (kind) {
      case '2d':
        return '2d';
      default:
        return '3d';
    }
  })();

  orientations.forEach(orientation => {
    const item = newViewerCellItem(seriesIndex, viewerMode, orientation);
    items.push(item);
    tmp = layoutReducer(tmp, {
      type: 'insertItemToEmptyCell',
      payload: { key: item.key }
    });
  });
  return [items, tmp];
};

const alphaNum = (length: number = 16) =>
  new Array(length)
    .fill(0)
    .map(() => String.fromCharCode(97 + Math.floor(Math.random() * 26)))
    .join('');

export const newViewerCellItem = (
  seriesIndex: number,
  viewerMode: ViewerMode,
  orientation: OrientationString,
  celestialRotateMode?: boolean,
  initialSection?: Section
): ViewerDef => {
  const key = alphaNum();
  return {
    key,
    seriesIndex,
    viewerMode,
    orientation,
    celestialRotateMode:
      celestialRotateMode === undefined
        ? orientation === 'oblique'
        : celestialRotateMode,
    initialSection
  };
};

const pvdEquals = (a: PartialVolumeDescriptor, b: PartialVolumeDescriptor) =>
  a && b && a.start === b.start && a.end === b.end && a.delta === b.delta;

export const initialState: CaseDetailState = {
  busy: false,
  caseData: null,
  patientInfo: undefined,
  editingRevisionIndex: -1,
  history: [],
  currentHistoryIndex: 0,
  refreshCounter: 0,
  caseAttributesAreValid: true,
  labelsWithInvalidAttributes: []
};

export type CaseDetailAction =
  | { type: 'setBusy'; payload: boolean }
  | {
      type: 'loadInitialCaseData';
      payload: {
        caseData: CaseDetail;
        patientInfo?: PatientInfo;
        seriesData: { [seriesUid: string]: Series };
        projectData: Project;
      };
    }
  | {
      type: 'loadRevisions';
      payload: { revisions: CaseRevision[]; revisionIndex: number };
    }
  | { type: 'startLoadRevision'; payload: { revisionIndex: number } }
  | { type: 'loadRevision'; payload: { revision: Revision } }
  | {
      type: 'initialLayoutDetermined';
      payload: {
        layoutItems: ViewerDef[];
        layout: LayoutInfo;
        activeLayoutKey: string | null;
      };
    }
  | {
      type: 'change';
      payload: {
        newData: EditingData;
        viewOnly?: boolean;
        /**
         * Tag is used to avoid pushing too many similar history items.
         * Changes with the same tag will be coalesced into one history item.
         * Pass nothing if each history item is important!
         */
        tag?: string;
      };
    }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'validateCaseAttributes'; payload: boolean }
  | {
      type: 'validateLabelAttributes';
      payload: { key: string; valid: boolean };
    }
  | {
      type: 'updateSeriesData';
      payload: { seriesData: { [seriesUid: string]: Series } };
    };

const reducer = produce((s: CaseDetailState, action: CaseDetailAction) => {
  switch (action.type) {
    case 'setBusy': {
      s.busy = action.payload;
      break;
    }
    case 'loadInitialCaseData': {
      const { caseData, patientInfo, seriesData, projectData } = action.payload;
      s.caseData = caseData;
      s.patientInfo = patientInfo;
      s.seriesData = seriesData;
      s.projectData = projectData;
      break;
    }
    case 'loadRevisions': {
      const { revisions, revisionIndex } = action.payload;
      s.caseData!.revisions = revisions;
      s.editingRevisionIndex = revisionIndex;
      s.busy = true;
      break;
    }
    case 'startLoadRevision': {
      const { revisionIndex } = action.payload;
      if (s.editingRevisionIndex !== revisionIndex) {
        s.editingRevisionIndex = revisionIndex;
        s.busy = true;
      }
      break;
    }
    case 'loadRevision': {
      const { revision } = action.payload;
      const prev = s.history[s.currentHistoryIndex];
      const sameSeriesSet =
        prev &&
        prev.revision.series.every(
          (s, i) =>
            s.seriesUid === revision.series[i]?.seriesUid &&
            pvdEquals(
              s.partialVolumeDescriptor,
              revision.series[i]?.partialVolumeDescriptor
            )
        );

      const [layoutItems, layout] = sameSeriesSet
        ? [prev.layoutItems, prev.layout]
        : [[], { columns: 1, rows: 1, positions: {} }];

      const editingData: EditingData = {
        revision,
        activeSeriesIndex: 0,
        activeLabelIndex: (revision.series[0].labels || []).length > 0 ? 0 : -1,
        layout,
        layoutItems,
        activeLayoutKey: layoutItems.length > 0 ? layoutItems[0].key : null,
        allLabelsHidden: false
      };
      s.history = [editingData];
      s.currentHistoryIndex = 0;
      s.refreshCounter++;
      s.busy = false;
      break;
    }
    case 'initialLayoutDetermined': {
      if (s.busy) throw new Error('Tried to change revision while loading');
      const { layoutItems, layout, activeLayoutKey } = action.payload;
      if (
        !(
          Object.keys(layout.positions).length > 0 &&
          layoutItems.length > 0 &&
          activeLayoutKey
        )
      ) {
        throw new Error('Layout is not specified.');
      }
      const currentHistory = s.history[s.currentHistoryIndex];
      if (
        Object.keys(currentHistory.layout.positions).length > 0 &&
        currentHistory.layoutItems.length > 0 &&
        currentHistory.activeLayoutKey
      ) {
        throw new Error('Layout is already fixed.');
      }
      s.history.forEach(i => {
        i.layout = layout;
        i.layoutItems = layoutItems;
        i.activeLayoutKey = activeLayoutKey;
      });
      break;
    }
    case 'change': {
      if (s.busy) throw new Error('Tried to change revision while loading');

      const currentHistory = s.history[s.currentHistoryIndex];
      if (
        Object.keys(currentHistory.layout.positions).length === 0 &&
        currentHistory.layoutItems.length === 0 &&
        !currentHistory.activeLayoutKey
      ) {
        throw new Error(
          'It is not possible to change the layout from the undefined state.'
        );
      }
      const { tag, newData } = action.payload;
      // Selection, visibility and layout changes must not mark a read-only case as edited.
      if (action.payload.viewOnly) {
        s.history[s.currentHistoryIndex] = newData;
        break;
      }
      s.history = s.history.slice(0, s.currentHistoryIndex + 1);
      if (typeof tag === 'string' && tag.length > 0 && tag === s.historyTag) {
        s.history.pop();
        s.currentHistoryIndex--;
      }
      s.history.push(newData);
      s.currentHistoryIndex++;
      if (s.history.length > maxHistoryLength) {
        s.history = s.history.slice(-maxHistoryLength);
        s.currentHistoryIndex = s.history.length - 1;
      }
      s.historyTag = tag;
      break;
    }
    case 'undo': {
      if (s.currentHistoryIndex > 0) {
        s.currentHistoryIndex--;
        s.refreshCounter++;
        // The next change is not coalesced with the one before
        s.historyTag = undefined;
      }
      break;
    }
    case 'redo': {
      if (s.currentHistoryIndex < s.history.length - 1) {
        s.currentHistoryIndex++;
        s.refreshCounter++;
        s.historyTag = undefined;
      }
      break;
    }
    case 'validateCaseAttributes': {
      const valid = action.payload;
      s.caseAttributesAreValid = valid;
      break;
    }
    case 'validateLabelAttributes': {
      const { key, valid } = action.payload;
      s.labelsWithInvalidAttributes = s.labelsWithInvalidAttributes.filter(
        s => s !== key
      );
      if (!valid) {
        s.labelsWithInvalidAttributes.push(key);
      }
      break;
    }
    case 'updateSeriesData': {
      const { seriesData } = action.payload;
      s.seriesData = seriesData;
      break;
    }
  }
});

export default reducer;

/** The payload of the action of the type */
type PayloadOf<T extends CaseDetailAction['type']> =
  Extract<CaseDetailAction, { type: T }> extends { payload: infer P }
    ? P
    : never;

export const setBusy = (payload: PayloadOf<'setBusy'>): CaseDetailAction => ({
  type: 'setBusy',
  payload
});
export const loadInitialCaseData = (
  payload: PayloadOf<'loadInitialCaseData'>
): CaseDetailAction => ({
  type: 'loadInitialCaseData',
  payload
});
export const loadRevisions = (
  payload: PayloadOf<'loadRevisions'>
): CaseDetailAction => ({
  type: 'loadRevisions',
  payload
});
export const startLoadRevision = (
  payload: PayloadOf<'startLoadRevision'>
): CaseDetailAction => ({
  type: 'startLoadRevision',
  payload
});
export const loadRevision = (
  payload: PayloadOf<'loadRevision'>
): CaseDetailAction => ({
  type: 'loadRevision',
  payload
});
export const initialLayoutDetermined = (
  payload: PayloadOf<'initialLayoutDetermined'>
): CaseDetailAction => ({
  type: 'initialLayoutDetermined',
  payload
});
export const change = (payload: PayloadOf<'change'>): CaseDetailAction => ({
  type: 'change',
  payload
});
export const undo = (): CaseDetailAction => ({ type: 'undo' });
export const redo = (): CaseDetailAction => ({ type: 'redo' });
export const validateCaseAttributes = (
  payload: PayloadOf<'validateCaseAttributes'>
): CaseDetailAction => ({
  type: 'validateCaseAttributes',
  payload
});
export const validateLabelAttributes = (
  payload: PayloadOf<'validateLabelAttributes'>
): CaseDetailAction => ({
  type: 'validateLabelAttributes',
  payload
});
export const updateSeriesData = (
  payload: PayloadOf<'updateSeriesData'>
): CaseDetailAction => ({
  type: 'updateSeriesData',
  payload
});
