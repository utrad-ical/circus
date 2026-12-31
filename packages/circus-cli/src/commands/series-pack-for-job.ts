import { exportVolume } from '../utils/exportVolume.ts';
import {
  defaultRange,
  editSeriesList,
  selectExportSeries,
  formatRange,
  type SelectedSeries
} from '../utils/seriesSelector.ts';
import type { CommandAction } from './CommandAction.ts';

const maxSeries = 10;

const action: CommandAction = ({ getFetch, prompts, isInputTTY }) => {
  return async (args: string[], options) => {
    const fetch = getFetch();
    let series: SelectedSeries[] | undefined = [];
    if (args.length) {
      if (args.length > maxSeries)
        throw new Error(`Up to ${maxSeries} series can be downloaded.`);
      for (const arg of args) series.push(await selectExportSeries(fetch, arg));
    } else {
      if (!isInputTTY) throw new Error('Specify the series.');
      series = await editSeriesList(fetch, [], {
        submitLabel: 'Start download',
        max: maxSeries,
        prompts,
        getDefaultRange: defaultRange
      });
      if (!series) {
        console.error('Canceled.');
        return;
      }
    }

    await exportVolume(fetch, options, {
      series: series
        .map(({ seriesUid, range }) => `${seriesUid}:${formatRange(range)}`)
        .join(',')
    });
  };
};

export default action;
