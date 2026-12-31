import type { Models } from '../interface.ts';
import { conflict } from '../middleware/errorHandler.ts';

/** Run in the transaction that deletes the resource. */
export const prepareForDeletion = async (
  models: Models,
  resourceType: 'clinicalCases' | 'series',
  resourceId: string,
  force: boolean
) => {
  const filter = { resourceType, 'items.resourceId': resourceId };
  if (!force) {
    if (await models.myList.findAsCursor(filter).hasNext()) {
      const name = resourceType === 'series' ? 'series' : 'case';
      throw conflict('IN_MY_LIST', `This ${name} is in someone's my list.`);
    }
    return;
  }
  for (const list of await models.myList.findAll(filter)) {
    const items = list.items.filter(item => item.resourceId !== resourceId);
    await models.myList.modifyOne(list.myListId, { items });
  }
};
