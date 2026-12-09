import type { PluginJobSearchItem } from '@utrad-ical/circus-api-schema';
import { pluginJobSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { formatDate, searchAction } from '../utils/searchCommand.ts';

export default searchAction<PluginJobSearchItem>(
  'plugin-jobs',
  pluginJobSearchFields,
  j => j.jobId,
  j => ({
    'job ID': j.jobId,
    plugin: j.pluginId,
    status: j.status,
    'series UID': j.series[0]?.seriesUid,
    created: formatDate(j.createdAt),
    finished: formatDate(j.finishedAt)
  })
);
