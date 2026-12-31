import { exportEach, exportVolume } from '../utils/exportVolume.ts';
import readIds from '../utils/readIds.ts';
import { formatRange, selectExportSeries } from '../utils/seriesSelector.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options) => {
    const ids = await readIds(args, options.idsFrom);
    if (!ids.length)
      throw new Error('No series UIDs found in the input files.');

    // Output names use the UID without the image range.
    const seen = new Set<string>();
    for (const spec of ids) {
      const [uid] = spec.split(':', 1);
      if (seen.has(uid))
        throw new Error(
          `Multiple ranges for series ${uid} would use the same output. Export them to separate directories.`
        );
      seen.add(uid);
    }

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
