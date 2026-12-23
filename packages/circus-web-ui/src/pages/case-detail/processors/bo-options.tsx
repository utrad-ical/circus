import Select from '#components/Select.tsx';
import React, { type FC, useCallback } from 'react';
import LabelDisplay from '../LabelDisplay.tsx';
import type { BooleanOperationsOptions } from './booleanOperationsProcessor.ts';
import { booleanOperations } from './booleanOperationsProcessor.ts';
import type { Editor } from './processor-types.ts';
import styles from './bo-options.module.css';
import shared from './VoxelOptions.module.css';

const RenderOperationType: FC<{ caption: string; symbol: string }> = props => {
  const { caption, symbol } = props;
  return (
    <span className={styles.operationType}>
      <span className={styles.symbol}>{symbol}</span> ({caption})
    </span>
  );
};

export const initialOptions: BooleanOperationsOptions = {
  operation: 'add',
  targetLabelIndex: -1 // unselected
};

export const OptionsEditor: Editor<BooleanOperationsOptions> = props => {
  const { value, onChange, activeLabelIndex, labels } = props;

  const targetIndexes = labels.flatMap((label, idx) =>
    label.type === 'voxel' && idx !== activeLabelIndex ? idx : []
  );

  const handleSelectLabel2 = (key: string) => {
    const targetLabelIndex = labels.findIndex(f => f.temporaryKey === key);
    onChange({ ...value, targetLabelIndex });
  };

  const options = [
    'unselected',
    ...targetIndexes.map(i => labels[i].temporaryKey)
  ];

  const RenderLabel = useCallback(
    (props: { caption: string }) => {
      const { caption } = props;
      if (caption === 'unselected') return <>Select Label...</>;
      const label = labels.find(l => l.temporaryKey === caption)!;
      return (
        <div className={styles.label}>
          <LabelDisplay label={label} />
        </div>
      );
    },
    [labels]
  );

  return (
    <div className={shared.grid}>
      <div>Label1:</div>
      <LabelDisplay label={labels[activeLabelIndex]} />
      <div>Operation:</div>
      <Select
        size="small"
        options={booleanOperations}
        value={value.operation}
        onChange={operation => onChange({ ...value, operation })}
        renderer={RenderOperationType}
      />
      <div>Label2:</div>
      <Select
        size="small"
        options={options}
        value={labels[value.targetLabelIndex]?.temporaryKey ?? 'unselected'}
        onChange={handleSelectLabel2}
        renderer={RenderLabel}
      />
    </div>
  );
};
