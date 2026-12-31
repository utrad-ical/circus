import { exportEach, exportVolume } from '../utils/exportVolume.ts';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options) => {
    const ids = await readIds(args, options.idsFrom);
    if (!ids.length) throw new Error('No case IDs found in the input files.');

    const fetch = getFetch();
    await exportEach('case', ids, options.skipOnError, id =>
      exportVolume(fetch, options, {
        caseIds: id,
        labelPackType: options.combined ? 'combined' : 'isolated',
        mhdLineEnding: options.crlf ? 'crlf' : 'lf',
        ...(options.fullOriginalVolume ? { fullOriginalVolume: '1' } : {})
      })
    );
  };
};

export default action;
