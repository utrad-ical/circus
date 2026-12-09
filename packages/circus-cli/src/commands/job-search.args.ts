import { pluginJobSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { searchArgs } from '../utils/searchCommand.ts';

export default searchArgs(
  'plug-in jobs',
  pluginJobSearchFields,
  `
        Examples:
          # Failed jobs in the last 2 weeks
          circus-cli job search 'status:failed createdAt:>=-2w'

          # Jobs of a plug-in that are not finished yet
          circus-cli job search 'pluginId:abc123 status:in_queue,processing'
  `
);
