import { combineMasks, type PackedMask } from './combineMasks.ts';
import generateUniqueId from '#utils/generateUniqueId.ts';
import { RawData, type VoxelCloud } from '@utrad-ical/circus-rs';
import createCurrentLabelsUpdator from '../createCurrentLabelsUpdator.ts';
import type { InternalLabelOf } from '../labelData.ts';
import { createNewLabelData } from '../labelData.ts';
import type { Processor, ProcessorProgress } from './processor-types.ts';

export const booleanOperationTypes = ['add', 'subtract', 'intersect'] as const;
export type BooleanOperationType = (typeof booleanOperationTypes)[number];

export interface BooleanOperationsOptions {
  operation: BooleanOperationType;
  targetLabelIndex: number;
}

export type LabelProcessor = (props: {
  options: BooleanOperationsOptions;
  reportProgress: (progress: ProcessorProgress) => void;
}) => void;

const booleanOperationsProcessor: Processor<BooleanOperationsOptions> = (
  options,
  input
) => {
  const {
    editingData,
    updateEditingData,
    selectedLabel: label,
    hints: { labelColors, initialAlpha },
    reportProgress
  } = input;
  if (label.type !== 'voxel') throw new TypeError('Invalid label passed.');

  const { operation, targetLabelIndex } = options;
  if (targetLabelIndex < 0) return;

  const targetLabel =
    editingData.revision.series[editingData.activeSeriesIndex].labels[
      targetLabelIndex
    ];
  if (targetLabel.type !== 'voxel')
    throw new TypeError('Invalid label passed.');

  reportProgress({ finished: false });
  const updateCurrentLabels = createCurrentLabelsUpdator(
    editingData,
    updateEditingData
  );

  const color =
    labelColors[
      Math.max(
        labelColors.indexOf(label.data.color) + 1,
        labelColors.indexOf(targetLabel.data.color) + 1
      ) % labelColors.length
    ];

  const pack = (mask: VoxelCloud): PackedMask => {
    const packed = mask.exportVolume();
    if (!packed) return null;
    const { volume, origin } = packed;
    return { origin, size: volume.getDimension(), data: volume.data };
  };
  const left = pack(label.data.mask);
  const right = pack(targetLabel.data.mask);

  const finish = (result: PackedMask) => {
    const symbol = { add: '+', subtract: '-', intersect: '∩' }[operation];
    const newLabel: InternalLabelOf<'voxel'> = {
      temporaryKey: generateUniqueId(),
      name: `(${label.name}) ${symbol} (${targetLabel.name})`,
      ...createNewLabelData('voxel', { color, alpha: initialAlpha }),
      attributes: {},
      hidden: false
    };
    if (result) {
      const volume = new RawData(result.size, 'binary');
      volume.assign(result.data);
      newLabel.data.mask.importVolume(volume, result.origin);
    }
    updateCurrentLabels(labels => {
      labels.splice(
        Math.max(editingData.activeLabelIndex + 1, targetLabelIndex + 1),
        0,
        newLabel
      );
    });
    reportProgress({ finished: true });
  };

  if (window.Worker) {
    const worker = new Worker(new URL('./bo-worker.ts', import.meta.url), {
      type: 'module'
    });
    worker.onmessage = (event: MessageEvent<PackedMask>) => finish(event.data);
    worker.postMessage(
      { left, right, operation },
      [left, right].flatMap(mask => (mask ? [mask.data] : []))
    );
  } else {
    finish(combineMasks({ left, right, operation }));
  }
};

export default booleanOperationsProcessor;
