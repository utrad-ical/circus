import type { Editor } from './processor-types.ts';
import Select from '#components/Select.tsx';
import React from 'react';
import type { CclOptions } from './ccl-processor.ts';
import { BufferSizeInput, NeighborsSelect } from './VoxelOptions.tsx';

const maximumCCNumOptions = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [
    i + 1,
    i === 0 ? '1 CC' : `${i + 1} CCs`
  ])
);

export const initialOptions: CclOptions = {
  maxOutputComponents: 2,
  neighbors: 26,
  bufferSize: 255
};

export const OptionsEditor: Editor<CclOptions> = props => {
  const { value, onChange } = props;
  return (
    <>
      <div>
        Maximum number of connected components (CCs)&nbsp;
        <Select
          size="small"
          options={maximumCCNumOptions}
          value={value.maxOutputComponents}
          onChange={maxOutputComponents =>
            onChange({ ...value, maxOutputComponents })
          }
          numericalValue
        />
      </div>
      <NeighborsSelect
        dimension={3}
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
