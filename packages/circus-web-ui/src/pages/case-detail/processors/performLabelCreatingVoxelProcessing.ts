import { alert } from '#components/dialogs.tsx';
import generateUniqueId from '#utils/generateUniqueId.ts';
import { RawData, type VoxelCloud } from '@utrad-ical/circus-rs';
import createCurrentLabelsUpdator from '../createCurrentLabelsUpdator.ts';
import { createNewLabelData, type InternalLabelOf } from '../labelData.ts';
import type { Processor, ProcessorInput } from './processor-types.ts';
import type { PackedMask } from './combineMasks.ts';
import {
  processVoxels,
  type VoxelJob,
  type VoxelOperation,
  type VoxelResponse,
  type VoxelResult
} from './processVoxels.ts';

export const packMask = (mask: VoxelCloud): PackedMask => {
  const packed = mask.exportVolume();
  if (!packed) return null;
  const { volume, origin } = packed;
  return { origin, size: volume.getDimension(), data: volume.data };
};

const runJob = async (job: VoxelJob): Promise<VoxelResult[]> => {
  if (!window.Worker) return processVoxels(job);
  const worker = new Worker(new URL('./voxel-worker.ts', import.meta.url), {
    type: 'module'
  });
  try {
    return await new Promise<VoxelResult[]>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<VoxelResponse>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data.results);
      };
      worker.onerror = event =>
        reject(new Error(event.message || 'Worker failed.'));
      worker.onmessageerror = () =>
        reject(new Error('Could not read worker result.'));
      const masks =
        job.type === 'booleanOperations' ? [job.left, job.right] : [job.mask];
      worker.postMessage(
        job,
        masks.flatMap(mask => (mask ? [mask.data] : []))
      );
    });
  } finally {
    worker.terminate();
  }
};

export const createVoxelProcessor = <O>(
  operation: (options: O) => VoxelOperation
): Processor<O> => {
  return (options, input) => {
    const label = input.selectedLabel;
    if (label.type !== 'voxel') throw new TypeError('Invalid label passed.');
    performLabelCreatingVoxelProcessing(
      {
        ...operation(options),
        name: label.name!,
        mask: packMask(label.data.mask)
      },
      input,
      input.editingData.activeLabelIndex,
      input.hints.labelColors.indexOf(label.data.color)
    );
  };
};

export const performLabelCreatingVoxelProcessing = async (
  job: VoxelJob,
  input: ProcessorInput,
  insertAfter: number,
  colorIndex: number
) => {
  const {
    editingData,
    updateEditingData,
    hints: { labelColors, initialAlpha = 1 },
    reportProgress
  } = input;

  reportProgress({ finished: false });
  try {
    const results = await runJob(job);
    const newLabels = results.map(
      ({ name, mask }, i): InternalLabelOf<'voxel'> => {
        const color = labelColors[(colorIndex + i + 1) % labelColors.length];
        const label = {
          temporaryKey: generateUniqueId(),
          name,
          ...createNewLabelData('voxel', { color, alpha: initialAlpha }),
          attributes: {},
          hidden: false
        };
        if (mask) {
          const volume = new RawData(mask.size, 'binary');
          volume.assign(mask.data);
          label.data.mask.importVolume(volume, mask.origin);
        }
        return label;
      }
    );
    const update = createCurrentLabelsUpdator(editingData, updateEditingData);
    update(labels => {
      labels.splice(insertAfter + 1, 0, ...newLabels);
    });
  } catch (error) {
    alert(error instanceof Error ? error.message : String(error));
  } finally {
    reportProgress({ finished: true });
  }
};
