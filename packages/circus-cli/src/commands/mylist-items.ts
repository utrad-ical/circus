import type {
  MyListItemsPatch,
  MyListItemsPatched
} from '@utrad-ical/circus-api-schema';
import readIds from '../utils/readIds.ts';
import type { CommandAction } from './CommandAction.ts';

const action =
  (operation: MyListItemsPatch['operation']): CommandAction =>
  ({ getFetch }) =>
  async (listId: string, args: string[], { idsFrom }) => {
    const resourceIds = await readIds(args, idsFrom);
    if (!resourceIds.length)
      throw new Error('No IDs found in the input files.');
    if (resourceIds.length > 1000)
      throw new Error('Specify up to 1000 IDs at a time.');
    const response = await getFetch()(
      `mylists/${encodeURIComponent(listId)}/items`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation,
          resourceIds
        } satisfies MyListItemsPatch)
      }
    );
    const { changedCount } = (await response.json()) as MyListItemsPatched;
    console.log(
      `${operation === 'add' ? 'Added' : 'Removed'} ${changedCount} of ${resourceIds.length} items.`
    );
  };

export default action;
