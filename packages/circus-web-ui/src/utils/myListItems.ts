import type { QueryClient } from '@tanstack/react-query';
import type {
  MyListItemsPatch,
  MyListItemsPatched,
  MyListResourceType,
  SearchResponse
} from '@utrad-ical/circus-api-schema';
import { api } from './api.ts';

const resources = {
  series: ['series', 'seriesUid'],
  clinicalCases: ['cases', 'caseId'],
  pluginJobs: ['plugin-jobs', 'jobId']
} as const;

export const updateMembership = <T extends { myListIds: string[] }>(
  item: T,
  myListId: string,
  operation: MyListItemsPatch['operation']
): T => {
  const add = operation === 'add';
  if (item.myListIds.includes(myListId) === add) return item;
  const myListIds = add
    ? [...item.myListIds, myListId]
    : item.myListIds.filter(id => id !== myListId);
  return { ...item, myListIds };
};

export const patchMyListItems = async (
  client: QueryClient,
  resourceType: MyListResourceType,
  myListId: string,
  data: MyListItemsPatch,
  scope: 'owned' | 'shared' = 'owned'
) => {
  const result = await api<MyListItemsPatched, MyListItemsPatch>(
    `mylists/${myListId}/items`,
    { method: 'patch', data }
  );
  const [path, key] = resources[resourceType];
  const ids = new Set(data.resourceIds);
  // Update membership on cached pages without repeating the search.
  type Row = { myListIds: string[] } & Record<typeof key, string>;
  if (scope === 'owned')
    client.setQueriesData<SearchResponse<Row>>(
      {
        predicate: ({ queryKey: [endPoint, kind] }) =>
          kind === 'search' &&
          (endPoint === path || String(endPoint).startsWith(`${path}/list/`))
      },
      page => {
        if (!page?.items.some(item => ids.has(item[key]))) return;
        return {
          ...page,
          items: page.items.map(item => {
            if (!ids.has(item[key])) return item;
            return updateMembership(item, myListId, data.operation);
          })
        };
      }
    );
  await client.invalidateQueries({
    predicate: ({ queryKey: [endPoint, type, id, queryScope] }) =>
      endPoint === 'my-list-memberships'
        ? queryScope === scope &&
          type === resourceType &&
          typeof id === 'string' &&
          ids.has(id)
        : (endPoint === 'mylists' && type === myListId) ||
          endPoint === `${path}/list/${myListId}`
  });
  return result;
};
