import generateUniqueId from '#utils/generateUniqueId.ts';
import createCurrentLabelsUpdator from '../createCurrentLabelsUpdator.ts';
import type { Processor } from './processor-types.ts';

export interface DuplicateOptions {
  newName: string;
}

const duplicateProcessor: Processor<DuplicateOptions> = (options, input) => {
  const {
    editingData,
    updateEditingData,
    selectedLabel: label,
    reportProgress
  } = input;

  const updateCurrentLabels = createCurrentLabelsUpdator(
    editingData,
    updateEditingData
  );

  updateCurrentLabels(labels => {
    labels.splice(editingData.activeLabelIndex + 1, 0, {
      ...label,
      temporaryKey: generateUniqueId(),
      name: options.newName,
      attributes: {},
      hidden: false
    });
  });

  reportProgress({ finished: true });
};

export default duplicateProcessor;
