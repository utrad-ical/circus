import { z } from 'zod';
import { num } from './formats.ts';

export const partialVolumeDescriptor = z
  .strictObject({
    start: num().describe('First DICOM instance number to include.'),
    end: num().describe('Last DICOM instance number to include.'),
    delta: num().describe(
      'Step between instance numbers. A negative step reverses the order.'
    )
  })
  .describe('Image range and order within the series.');
