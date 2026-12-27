import { z } from 'zod';
import { dicomUid } from './formats.ts';
import { partialVolumeDescriptor } from './partialVolumeDescriptor.ts';

export const seriesEntry = z.strictObject({
  seriesUid: dicomUid().describe('DICOM Series Instance UID.'),
  partialVolumeDescriptor
});
