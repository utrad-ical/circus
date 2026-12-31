import { exportEach, exportVolume } from '../utils/exportVolume.ts';
import readIds from '../utils/readIds.ts';
import { formatRange, selectExportSeries } from '../utils/seriesSelector.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options) => {
    const ids = await readIds(args, options.idsFrom);
    if (!ids.length)
      throw new Error('No series UIDs found in the input files.');

    const fetch = getFetch();
    await exportEach('series', ids, options.skipOnError, async spec => {
      const { seriesUid, range } = await selectExportSeries(fetch, spec);
      await exportVolume(fetch, options, {
        series: `${seriesUid}:${formatRange(range)}`
      });
    });
  };
};

export default action;
