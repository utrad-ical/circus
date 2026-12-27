import { z } from 'zod';
import { dicomUid } from './formats.ts';
import { partialVolumeDescriptor } from './partialVolumeDescriptor.ts';

export const seriesEntryWithAutoPvd = z.strictObject({
  seriesUid: dicomUid().describe('DICOM Series Instance UID.'),
  partialVolumeDescriptor: z
    .union([z.literal('auto'), partialVolumeDescriptor])
    .describe(
      'Image range and step, or "auto" to use the first continuous range in the order determined by the server.'
    )
});
