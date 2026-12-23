import { alert } from '#components/dialogs.tsx';
import { layoutReducer } from '#components/gridLayout.ts';
import { getSectionFromPoints } from '@utrad-ical/circus-rs';
import { newViewerCellItem } from '../caseStore.ts';
import type { InternalLabelOf } from '../labelData.ts';
import type { Processor } from './processor-types.ts';

const sectionPoints = (points: InternalLabelOf<'point'>[], name: string) => {
  const suffix = name.indexOf('[');
  if (suffix < 0) {
    throw new Error(
      'The name of the three point annotations must be suffixed by [1], [2] and [3]'
    );
  }
  const base = name.slice(0, suffix);
  return [1, 2, 3].map(i => {
    const labelName = `${base}[${i}]`;
    const matches = points.filter(label => label.name?.startsWith(labelName));
    if (!matches.length)
      throw new Error(`There is no point annotation named "${labelName}"`);
    if (matches.length !== 1)
      throw new Error(
        `There are "${matches.length}" point annotations named "${labelName}"`
      );
    return matches[0].data.location;
  });
};

const addNewSectionFromPoints: Processor<null> = (_, input) => {
  const {
    editingData,
    selectedLabel,
    updateEditingData,
    reportProgress,
    hints: { seriesMetadata, viewers }
  } = input;
  const { activeSeriesIndex, revision, layout, layoutItems, activeLayoutKey } =
    editingData;
  try {
    const keys = Object.keys(layout.positions).filter(key =>
      layoutItems.some(
        item => item.key === key && item.seriesIndex === activeSeriesIndex
      )
    );
    const key =
      activeLayoutKey && keys.includes(activeLayoutKey)
        ? activeLayoutKey
        : keys[0];
    const viewer = viewers[key];
    const state = viewer?.getState();
    if (
      seriesMetadata[activeSeriesIndex]?.mode !== '3d' ||
      state?.type !== 'mpr'
    )
      throw new Error('Select an MPR view first.');

    const points = revision.series[activeSeriesIndex].labels.filter(
      label => label.type === 'point'
    );
    const section = getSectionFromPoints(
      sectionPoints(points, selectedLabel.name ?? ''),
      state.section.xAxis,
      state.section.yAxis
    );
    const item = newViewerCellItem(
      activeSeriesIndex,
      '3d',
      'oblique',
      false,
      section
    );
    item.initialResolution = viewer.getResolution();
    const next = layoutReducer(layout, {
      type: 'insertItemToEmptyCell',
      payload: { key: item.key }
    });
    updateEditingData(d => {
      d.layoutItems.push(item);
      d.layout = next;
      d.activeLayoutKey = item.key;
    });
  } catch (error) {
    alert(error instanceof Error ? error.message : String(error));
  } finally {
    reportProgress({ finished: true });
  }
};

export default addNewSectionFromPoints;
