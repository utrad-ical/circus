import { caseSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { searchArgs } from '../utils/searchCommand.ts';

export default searchArgs(
  'cases',
  caseSearchFields,
  `
        Examples:
          # Cases in a project with either of the tags
          circus-cli case search 'projectId:abc123 tag:"needs review",done'

          # Cases updated today, without the tag "excluded"
          circus-cli case search 'updatedAt:today -tag:excluded'

          # Export the found cases
          circus-cli case search 'tag:done' --ids --limit 200 > ids.txt
          circus-cli case export --ids-from ids.txt
  `
);
