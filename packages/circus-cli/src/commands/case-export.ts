import { exportVolume } from '../utils/exportVolume.ts';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options) => {
    const ids = await readIds(args, options.idsFrom);
    if (!ids.length) throw new Error('No case IDs found in the input files.');

    const fetch = getFetch();
    let failed = 0;
    for (const [index, id] of ids.entries()) {
      if (ids.length > 1)
        console.log(`Case ${index + 1} of ${ids.length}: ${id}`);
      try {
        await exportVolume(fetch, options, {
          caseIds: id,
          labelPackType: options.combined ? 'combined' : 'isolated',
          mhdLineEnding: options.crlf ? 'crlf' : 'lf',
          ...(options.fullOriginalVolume ? { fullOriginalVolume: '1' } : {})
        });
      } catch (err) {
        if (!options.skipOnError) throw err;
        failed++;
        const reason = err instanceof Error ? err.message : String(err);
        console.error(`Failed to export case ${id}: ${reason}`);
      }
    }
    if (options.skipOnError) {
      console.log(`Exported ${ids.length - failed} case(s), ${failed} failed.`);
      if (failed) process.exitCode = 1;
    }
  };
};

export default action;
