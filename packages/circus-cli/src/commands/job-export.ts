import type { PluginJobExportQuery } from '@utrad-ical/circus-api-schema';
import { exportArchive, exportEach } from '../utils/exportVolume.ts';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options) => {
    const ids = await readIds(args, options.idsFrom);
    if (!ids.length) throw new Error('No job IDs found in the input files.');
    const fetch = getFetch();
    const query = {
      noAttachments: options.attachments === false ? '1' : undefined,
      include: options.include as string[] | undefined
    } satisfies PluginJobExportQuery;
    await exportEach('job', ids, options.skipOnError, async id => {
      const params = new URLSearchParams();
      if (query.noAttachments) params.set('noAttachments', query.noAttachments);
      for (const glob of query.include ?? []) params.append('include', glob);
      await exportArchive(fetch, options, {
        id,
        kind: 'job',
        endpoint: `plugin-jobs/${encodeURIComponent(id)}/export`,
        params
      });
    });
  };
};

export default action;
