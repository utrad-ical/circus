import { z } from 'zod';
import { dicomUid } from './formats.ts';
import { label, labelCreate } from './label.ts';
import { partialVolumeDescriptor } from './partialVolumeDescriptor.ts';

export const revisionSeriesEntry = z.strictObject({
  seriesUid: dicomUid().describe('DICOM Series Instance UID.'),
  partialVolumeDescriptor,
  labels: z.array(label).describe('The list of labels attached to this series.')
});

/** A series in a new revision */
export const revisionSeriesEntryCreate = revisionSeriesEntry.extend({
  labels: z
    .array(labelCreate)
    .describe('Annotations on this series in the new revision.')
});
