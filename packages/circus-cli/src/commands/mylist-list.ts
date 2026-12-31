import easyTable from 'easy-table';
import { stripVTControlCharacters } from 'node:util';
import { getLists, typeLabel } from '../utils/myLists.ts';
import { formatDate } from '../utils/searchCommand.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async ({ json }) => {
    const lists = await getLists(getFetch());
    if (json) console.log(JSON.stringify(lists, null, 2));
    else if (!lists.length) console.log('No lists.');
    else
      console.log(
        easyTable.print(
          lists.map(l => ({
            type: typeLabel(l.resourceType),
            'list ID': l.myListId,
            name: stripVTControlCharacters(l.name),
            owner: l.owner ?? 'You',
            created: formatDate(l.createdAt)
          }))
        )
      );
  };

export default action;
