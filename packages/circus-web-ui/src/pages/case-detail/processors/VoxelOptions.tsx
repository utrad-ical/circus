import React, { type FC } from 'react';
import NumberInput from '#components/NumberInput.tsx';
import Select from '#components/Select.tsx';
import styles from './VoxelOptions.module.css';

const planar = { 4: '4-neighbors', 8: '8-neighbors' };
const spatial = { 6: '6-neighbors', 26: '26-neighbors' };
const maxBufferSize = 2 ** 16 - 1;

export const NeighborsSelect = <T extends 4 | 8 | 6 | 26>(props: {
  dimension: 2 | 3;
  value: T;
  onChange: (neighbors: T) => void;
}) => {
  const { dimension, value, onChange } = props;
  return (
    <div>
      Neighbors to decide same CC&nbsp;
      <Select<T>
        size="small"
        options={dimension === 2 ? planar : spatial}
        value={value}
        onChange={onChange}
        numericalValue
      />
    </div>
  );
};

export const BufferSizeInput: FC<{
  value: number;
  onChange: (size: number) => void;
}> = props => {
  const { value, onChange } = props;
  return (
    <label className={styles.bufferSize}>
      Maximum number of tentative labels
      <NumberInput
        name="bufferSize"
        min={1}
        max={maxBufferSize}
        value={value}
        onChange={v => {
          if (
            v !== undefined &&
            Number.isInteger(v) &&
            v >= 1 &&
            v <= maxBufferSize
          )
            onChange(v);
        }}
      />
    </label>
  );
};
