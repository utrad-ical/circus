import type { MyListResourceType } from '@utrad-ical/circus-api-schema';
import type { Models } from '../interface.ts';

const keys = {
  series: 'seriesUid',
  clinicalCases: 'caseId',
  pluginJobs: 'jobId'
} as const;

/** Enrich just the returned page in one query, including on shared list pages. */
export const attachMyListIds = async (
  models: Models,
  ownerEmail: string,
  resourceType: MyListResourceType,
  items: Record<string, unknown>[]
) => {
  if (!items.length) return;
  const key = keys[resourceType];
  const memberships = new Map<string, string[]>();
  for (const item of items) {
    const id = item[key] as string;
    if (!memberships.has(id)) memberships.set(id, []);
    item.myListIds = memberships.get(id);
  }
  const ids = [...memberships.keys()];
  const lists = await models.myList.aggregate([
    { $match: { ownerEmail, resourceType, 'items.resourceId': { $in: ids } } },
    {
      $project: {
        myListId: 1,
        ids: { $setIntersection: ['$items.resourceId', { $literal: ids }] }
      }
    }
  ]);
  for (const list of lists) {
    for (const id of list.ids) memberships.get(id)!.push(list.myListId);
  }
};
