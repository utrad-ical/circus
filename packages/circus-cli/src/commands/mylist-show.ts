import { summaryPrinter } from '../utils/show.ts';
import { getJson } from '../utils/api.ts';
import type { MyListWithItems } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters } from 'node:util';
import { typeLabel } from '../utils/myLists.ts';
import type { CommandAction } from './CommandAction.ts';

export const printListSummary = (
  list: MyListWithItems,
  stream: NodeJS.WriteStream = process.stdout
) => {
  const { log, style } = summaryPrinter(stream);
  const name = style('bold', stripVTControlCharacters(list.name));
  const count = list.resourceIds.length;
  log(
    `${name} · ${typeLabel(list.resourceType)} · ${count} ${count === 1 ? 'item' : 'items'}`
  );
};

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, { ids, json }) => {
    const list = await getJson<MyListWithItems>(
      getFetch(),
      'mylists/' + encodeURIComponent(id)
    );
    if (json) {
      console.log(JSON.stringify(list, null, 2));
      return;
    }
    if (!ids) printListSummary(list);
    for (const item of list.resourceIds) console.log(item);
  };

export default action;
