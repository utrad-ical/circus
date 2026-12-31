import type { MyListWithItems } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters, styleText } from 'node:util';
import { typeLabel } from '../utils/myLists.ts';
import type { CommandAction } from './CommandAction.ts';

export const printListSummary = (list: MyListWithItems) => {
  const name = styleText('bold', stripVTControlCharacters(list.name));
  const count = list.resourceIds.length;
  console.log(
    `${name} · ${typeLabel(list.resourceType)} · ${count} ${count === 1 ? 'item' : 'items'}`
  );
};

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, { ids, json }) => {
    const response = await getFetch()('mylists/' + encodeURIComponent(id));
    const list = (await response.json()) as MyListWithItems;
    if (json) {
      console.log(JSON.stringify(list, null, 2));
      return;
    }
    if (!ids) printListSummary(list);
    for (const item of list.resourceIds) console.log(item);
  };

export default action;
