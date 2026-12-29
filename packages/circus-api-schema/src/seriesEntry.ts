import { z } from 'zod';
import { dicomUid } from './formats.ts';
import { partialVolumeDescriptor } from './partialVolumeDescriptor.ts';

export const seriesEntry = z.strictObject({
  seriesUid: dicomUid().describe('DICOM Series Instance UID.'),
  partialVolumeDescriptor
});

// Labels and attributes can change without changing the series configuration.
export const sameSeriesConfiguration = (
  a: z.infer<typeof seriesEntry>[],
  b: z.infer<typeof seriesEntry>[]
) =>
  a.length === b.length &&
  a.every(({ seriesUid, partialVolumeDescriptor: range }, i) => {
    const other = b[i].partialVolumeDescriptor;
    return (
      seriesUid === b[i].seriesUid &&
      range.start === other.start &&
      range.end === other.end &&
      range.delta === other.delta
    );
  });
