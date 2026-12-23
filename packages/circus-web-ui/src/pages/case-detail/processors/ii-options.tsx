import type { Editor } from './processor-types.ts';
import Select from '#components/Select.tsx';
import React from 'react';
import {
  orientations,
  type IntersliceInterpolationOptions
} from './sliceProcessing.ts';
import styles from './VoxelOptions.module.css';

const modeOptions = {
  Single: 'Single',
  Multi: 'Multiple'
};

export const initialOptions: IntersliceInterpolationOptions = {
  orientation: 'Axial',
  mode: 'Multi'
};

export const OptionsEditor: Editor<IntersliceInterpolationOptions> = props => {
  const { value, onChange } = props;
  return (
    <div className={styles.grid}>
      Orientation
      <Select
        size="small"
        options={orientations}
        value={value.orientation}
        onChange={v => onChange({ ...value, orientation: v })}
      />
      Mode
      <Select
        size="small"
        options={modeOptions}
        value={value.mode}
        onChange={v => onChange({ ...value, mode: v })}
      />
    </div>
  );
};
