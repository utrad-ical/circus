import React from 'react';
import { inputFields, type PluginInputs } from '@utrad-ical/circus-api-schema';
import {
  parseSearchQuery,
  printSearchQuery
} from '@utrad-ical/circus-api-schema/searchQuery';
import type { Editor } from '#components/editorTypes.tsx';
import Button from '#components/Button.tsx';
import NumberInput from '#components/NumberInput.tsx';
import Select from '#components/Select.tsx';
import { confirm } from '#components/dialogs.tsx';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import { seriesUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './PluginInputsEditor.module.css';

const PluginInputsEditor: Editor<PluginInputs | undefined> = props => {
  const { value = {}, onChange } = props;
  const { domains } = useLoginUser();
  const fields: UiFields = [
    ...seriesUiFields(domains).filter(f => Object.hasOwn(inputFields, f.key)),
    { key: 'bodyPart', label: 'Body part', category: 'Series', kind: 'text' },
    {
      key: 'manufacturer',
      label: 'Manufacturer',
      category: 'Equipment',
      kind: 'text'
    },
    {
      key: 'modelName',
      label: 'Model name',
      category: 'Equipment',
      kind: 'text'
    },
    {
      key: 'stationName',
      label: 'Station name',
      category: 'Equipment',
      kind: 'text'
    },
    {
      key: 'width',
      label: 'Width (pixels)',
      category: 'Images',
      kind: 'number'
    },
    {
      key: 'height',
      label: 'Height (pixels)',
      category: 'Images',
      kind: 'number'
    },
    {
      key: 'imageCount',
      label: 'Images in series',
      category: 'Images',
      kind: 'number'
    },
    {
      key: 'inputImageCount',
      label: 'Images in selected range',
      category: 'Images',
      kind: 'number'
    }
  ];
  const { minSeries, maxSeries, filters = '' } = value;
  const ordered = Array.isArray(filters);
  const rows = ordered && filters.length ? filters : [ordered ? '' : filters];
  const update = (filters: string | string[]) =>
    onChange({ ...value, filters });
  const changeMode = async (mode: 'all' | 'ordered') => {
    if (mode === 'ordered' && !ordered) update([filters]);
    if (mode === 'all' && ordered) {
      if (
        filters.slice(1).some(Boolean) &&
        !(await confirm(
          'Apply the first condition to all series and discard the other conditions?'
        ))
      )
        return;
      update(filters[0] ?? '');
    }
  };
  return (
    <div className={styles.inputs}>
      <div className={styles.options}>
        <label>
          Minimum series
          <NumberInput
            min={1}
            step={1}
            placeholder="1"
            value={minSeries}
            onChange={minSeries => onChange({ ...value, minSeries })}
          />
        </label>
        <label>
          Maximum series
          <NumberInput
            min={1}
            step={1}
            placeholder="No limit"
            value={maxSeries}
            onChange={maxSeries => onChange({ ...value, maxSeries })}
          />
        </label>
        <Select
          options={{ all: 'All series', ordered: 'By input order' }}
          value={ordered ? 'ordered' : 'all'}
          onChange={changeMode}
        />
      </div>
      {rows.map((text, i) => (
        <div className={styles.condition} key={i}>
          {ordered && <strong>Series {i + 1}</strong>}
          <SearchConditionBar
            fields={fields}
            schemaFields={inputFields}
            value={parseSearchQuery(text)}
            textPlaceholder="modality:MR width:>=256 inputImageCount:20..200"
            onChange={node => {
              const next = printSearchQuery(node);
              update(ordered ? rows.map((v, j) => (j === i ? next : v)) : next);
            }}
          />
        </div>
      ))}
      {ordered && (
        <div className={styles.options}>
          <Button
            size="small"
            icon="material-add"
            disabled={maxSeries !== undefined && rows.length >= maxSeries}
            onClick={() => update([...rows, ''])}
          >
            Add position
          </Button>
          {rows.length > 1 && (
            <Button size="small" onClick={() => update(rows.slice(0, -1))}>
              Remove last position
            </Button>
          )}
          <small>Positions without a condition accept any series.</small>
        </div>
      )}
    </div>
  );
};
export default PluginInputsEditor;
