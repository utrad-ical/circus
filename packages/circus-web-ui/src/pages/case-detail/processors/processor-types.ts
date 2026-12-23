import type { FC } from 'react';
import type { Viewer, DicomVolumeMetadata } from '@utrad-ical/circus-rs';
import type { InternalLabel, LabelType } from '../labelData.ts';
import type { EditingData, EditingDataUpdater } from '../revisionData.ts';
import addNewSectionFromPoints from './addNewSectionFromPoints.ts';
import * as bo from './bo-options.tsx';
import booleanOperationsProcessor from './booleanOperationsProcessor.ts';
import * as ccl from './ccl-options.tsx';
import * as duplicate from './duplicate-options.tsx';
import duplicateProcessor from './duplicateProcessor.ts';
import * as ed from './ed-options.tsx';
import * as hf from './hf-options.tsx';
import * as ii from './ii-options.tsx';
import type { VoxelOperation } from './processVoxels.ts';
import { createVoxelProcessor } from './performLabelCreatingVoxelProcessing.ts';

export type Editor<T> = FC<{
  value: T;
  onChange: (value: T) => void;
  activeLabelIndex: number;
  labels: InternalLabel[];
}>;

export const processorTypes = [
  'ccl',
  'filling',
  'erosion',
  'dilation',
  'interpolation',
  'section',
  'duplicate',
  'booleanOperations'
] as const;

export type ProcessorType = (typeof processorTypes)[number];

// Without `value`, the progress is shown as indeterminate
export type ProcessorProgress = {
  readonly value?: number;
  readonly label?: string;
  readonly finished?: boolean;
};

export interface ProcessorInput {
  editingData: EditingData;
  selectedLabel: InternalLabel;
  updateEditingData: EditingDataUpdater;
  reportProgress: (progress: ProcessorProgress) => void;
  hints: {
    seriesMetadata: (DicomVolumeMetadata | undefined)[];
    viewers: { [index: string]: Viewer };
    labelColors: string[];
    initialAlpha: number;
  };
}

/** Apply edits via updateEditingData and signal completion via reportProgress. */
export type Processor<T> = (options: T, input: ProcessorInput) => void;

interface ProcessorModalConfiguration<T> {
  title: string;
  optionsEditor: Editor<T>;
  initialOptions: T;
}

interface ProcessorDefinition {
  caption: string;
  labelType: LabelType[];
  processor: Processor<any>;
  settingsModal?: ProcessorModalConfiguration<any>;
}

const voxelDefinition = <T>(
  caption: string,
  editor: { OptionsEditor: Editor<T>; initialOptions: T },
  operation: (options: T) => VoxelOperation,
  title = caption
): ProcessorDefinition => {
  return {
    caption,
    labelType: ['voxel'],
    settingsModal: {
      title,
      optionsEditor: editor.OptionsEditor,
      initialOptions: editor.initialOptions
    },
    processor: createVoxelProcessor(operation)
  };
};

export const processors: Record<ProcessorType, ProcessorDefinition> = {
  ccl: voxelDefinition(
    'CCL',
    ccl,
    options => ({ type: 'ccl', options }),
    'Connected component labeling (CCL)'
  ),
  filling: voxelDefinition('Hole filling', hf, options => ({
    type: 'filling',
    options
  })),
  erosion: voxelDefinition('Erosion', ed, options => ({
    type: 'erosion',
    options
  })),
  dilation: voxelDefinition('Dilation', ed, options => ({
    type: 'dilation',
    options
  })),
  interpolation: voxelDefinition('Interslice interpolation', ii, options => ({
    type: 'interpolation',
    options
  })),
  section: {
    caption: 'Three points to section',
    labelType: ['point'],
    processor: addNewSectionFromPoints
  },
  duplicate: {
    caption: 'Duplicate',
    labelType: [
      'voxel',
      'rectangle',
      'ellipse',
      'cuboid',
      'ellipsoid',
      'point',
      'ruler'
    ],
    settingsModal: {
      title: 'Duplicate',
      optionsEditor: duplicate.OptionsEditor,
      initialOptions: duplicate.initialOptions
    },
    processor: duplicateProcessor
  },
  booleanOperations: {
    caption: 'Boolean operations',
    labelType: ['voxel'],
    settingsModal: {
      title: 'Boolean operations',
      optionsEditor: bo.OptionsEditor,
      initialOptions: bo.initialOptions
    },
    processor: booleanOperationsProcessor
  }
};
