import { seriesSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { searchArgs } from '../utils/searchCommand.ts';

export default searchArgs(
  'series',
  seriesSearchFields,
  `
        Examples:
          # CT series of patients aged 40 to 60
          circus-cli series search 'modality:CT age:40..60'

          # Series imported in the last 7 days, oldest first
          circus-cli series search 'createdAt:>=-7d' --sort createdAt

          # Conditions starting with "-" work as well
          circus-cli series search '-modality:CR'

          # Download the volumes of the found series, one by one
          circus-cli series search 'patientId:00123' --ids --limit 200 > series.txt
          circus-cli series export --ids-from series.txt
  `
);
