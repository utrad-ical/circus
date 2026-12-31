import type { MyListWithItems } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters, styleText } from 'node:util';
import { typeLabel } from '../utils/myLists.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, { ids, json }) => {
    const response = await getFetch()('mylists/' + encodeURIComponent(id));
    const list = (await response.json()) as MyListWithItems;
    if (json) {
      console.log(JSON.stringify(list, null, 2));
      return;
    }
    if (!ids) {
      const name = styleText('bold', stripVTControlCharacters(list.name));
      console.log(
        `${name} · ${typeLabel(list.resourceType)} · ${list.resourceIds.length} items`
      );
    }
    for (const item of list.resourceIds) console.log(item);
  };

export default action;
