import type { Editor } from './processor-types.ts';
import Select from '#components/Select.tsx';
import React from 'react';
import { orientations, type HoleFillingOptions } from './sliceProcessing.ts';
import { BufferSizeInput, NeighborsSelect } from './VoxelOptions.tsx';

export const initialOptions: HoleFillingOptions = {
  dimension: 2,
  neighbors: 4,
  orientation: 'Axial',
  bufferSize: 255
};

export const OptionsEditor: Editor<HoleFillingOptions> = props => {
  const { value, onChange } = props;
  const changeDimension = (dimension: 2 | 3) => {
    const diagonals = value.neighbors === 8 || value.neighbors === 26;
    const neighbors =
      dimension === 2 ? (diagonals ? 8 : 4) : diagonals ? 26 : 6;
    onChange({ ...value, dimension, neighbors });
  };
  return (
    <>
      <div>
        Dimension&nbsp;
        <Select
          size="small"
          options={{ 2: '2D', 3: '3D' }}
          value={value.dimension}
          onChange={changeDimension}
          numericalValue
        />
        {value.dimension === 2 && (
          <>
            &ensp;Orientation&nbsp;
            <Select
              size="small"
              options={orientations}
              value={value.orientation}
              onChange={orientation => onChange({ ...value, orientation })}
            />
          </>
        )}
      </div>
      <NeighborsSelect
        dimension={value.dimension}
        value={value.neighbors}
        onChange={neighbors => onChange({ ...value, neighbors })}
      />
      <BufferSizeInput
        value={value.bufferSize}
        onChange={bufferSize => onChange({ ...value, bufferSize })}
      />
    </>
  );
};
