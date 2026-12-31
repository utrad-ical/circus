import { jsonBody, readReceipt } from '../utils/api.ts';
import {
  type MyListItemsPatch,
  myListItemsPatched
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
        ...jsonBody({ operation, resourceIds } satisfies MyListItemsPatch)
      }
    );
    const { changedCount } = await readReceipt(response, myListItemsPatched);
    console.error(
      `${operation === 'add' ? 'Added' : 'Removed'} ${changedCount} of ${resourceIds.length} items.`
    );
  };

export default action;
