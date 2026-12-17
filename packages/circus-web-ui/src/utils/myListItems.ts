import type { QueryClient } from '@tanstack/react-query';
import type {
  MyListItemsPatch,
  MyListItemsPatched
} from '@utrad-ical/circus-api-schema';
import { api } from './api.ts';

export const patchMyListItems = async (
  client: QueryClient,
  myListId: string,
  data: MyListItemsPatch
) => {
  const result = await api<MyListItemsPatched, MyListItemsPatch>(
    `mylists/${myListId}/items`,
    { method: 'patch', data }
  );
  await client.invalidateQueries({
    predicate: ({ queryKey: [endPoint, , id] }) =>
      endPoint === 'my-list-memberships'
        ? typeof id === 'string' && data.resourceIds.includes(id)
        : typeof endPoint === 'string' && endPoint.endsWith(`/list/${myListId}`)
  });
  return result;
};
