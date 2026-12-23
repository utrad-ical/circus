import {
  packMask,
  performLabelCreatingVoxelProcessing
} from './performLabelCreatingVoxelProcessing.ts';
import type { Processor } from './processor-types.ts';

export const booleanOperations = {
  add: { symbol: '+', caption: 'Add' },
  subtract: { symbol: '-', caption: 'Subtract' },
  intersect: { symbol: '∩', caption: 'Intersect' }
};
export type BooleanOperationType = keyof typeof booleanOperations;

export interface BooleanOperationsOptions {
  operation: BooleanOperationType;
  targetLabelIndex: number;
}

const booleanOperationsProcessor: Processor<BooleanOperationsOptions> = (
  { operation, targetLabelIndex },
  input
) => {
  const {
    editingData,
    selectedLabel: label,
    hints: { labelColors }
  } = input;
  if (targetLabelIndex < 0) return;
  const target =
    editingData.revision.series[editingData.activeSeriesIndex].labels[
      targetLabelIndex
    ];
  if (label.type !== 'voxel' || target.type !== 'voxel')
    throw new TypeError('Invalid label passed.');

  const { symbol } = booleanOperations[operation];
  performLabelCreatingVoxelProcessing(
    {
      type: 'booleanOperations',
      operation,
      name: `(${label.name}) ${symbol} (${target.name})`,
      left: packMask(label.data.mask),
      right: packMask(target.data.mask)
    },
    input,
    Math.max(editingData.activeLabelIndex, targetLabelIndex),
    Math.max(
      labelColors.indexOf(label.data.color),
      labelColors.indexOf(target.data.color)
    )
  );
};

export default booleanOperationsProcessor;
