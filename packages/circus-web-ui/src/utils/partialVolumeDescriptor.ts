import type { PartialVolumeDescriptor } from '@utrad-ical/circus-rs';
import type { SeriesEntry } from '#components/SeriesSelector.tsx';
import { createDraft, finishDraft } from 'immer';
import * as mr from 'multi-integer-range';
import { seriesQuery } from '../queries.ts';
import { queryClient } from '../queryClient.ts';
import asyncMap from './asyncMap.ts';

export const defaultPvd = (images: string): PartialVolumeDescriptor => {
  const range = mr.parse(images);
  if (range.length === 0 || mr.isUnbounded(range))
    throw new Error('Invalid images string');
  const firstSegment = range[0];
  return { start: firstSegment[0], end: firstSegment[1], delta: 1 };
};

export const defaultPvdFromSeries = async (seriesUid: string) => {
  const series = await queryClient.ensureQueryData(seriesQuery(seriesUid));
  return defaultPvd(series.images);
};

/**
 * Fills a partial volume descriptor when empty, and
 * returns an array of `SeriesEntry` suitable for job/case registration.
 */
export const fillPartialVolumeDescriptors = async (
  entries: SeriesEntry[]
): Promise<SeriesEntry[]> => {
  const draft = createDraft(entries);
  await asyncMap(draft, async entry => {
    if (
      !entry.partialVolumeDescriptor ||
      entry.partialVolumeDescriptor === 'auto'
    ) {
      entry.partialVolumeDescriptor = await defaultPvdFromSeries(
        entry.seriesUid
      );
    }
  });
  return finishDraft(draft);
};

export default fillPartialVolumeDescriptors;
