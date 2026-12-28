import { z } from 'zod';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import {
  handleDelete,
  handleGet,
  handleGetMemberships,
  handlePatchItems,
  handlePatchList,
  handlePost,
  handleSearch
} from './index.ts';
import {
  myListCreate,
  myListCreated,
  myListItemsPatch,
  myListItemsPatched,
  myListMemberships,
  myListPatch,
  myLists,
  myListWithItems
} from '@utrad-ical/circus-api-schema';

export const getMyLists = defineRoute({
  verb: 'get',
  path: '/mylists',
  description:
    "Lists the current user's own lists in descending indicator priority.",
  response: myLists
});

export const getMyListMemberships = defineRoute({
  verb: 'get',
  path: '/mylists/containing/:resourceType/:resourceId',
  query: z.strictObject({
    scope: z
      .enum(['owned', 'shared'])
      .default('owned')
      .describe('Choose your own lists or lists shared with you as an editor.')
  }),
  description:
    'Returns the IDs of lists containing the specified series, case or job.',
  response: myListMemberships
});

export const getMyList = defineRoute({
  verb: 'get',
  path: '/mylists/:myListId',
  description:
    'Returns the specified my list with its items. ' +
    'Available to the owner and the editors, or anyone if it is public.',
  response: myListWithItems
});

export const postMyList = defineRoute({
  verb: 'post',
  path: '/mylists',
  responseStatus: 201,
  description: 'Creates a new my list. A public list requires publishMyList.',
  request: myListCreate,
  response: myListCreated
});

export const patchMyList = defineRoute({
  verb: 'patch',
  path: '/mylists/:myListId',
  responseStatus: 204,
  description:
    'Changes the name, indicator, public status and editors of the specified ' +
    'my list. Only the owner can edit a list. Making a private list public requires publishMyList.',
  request: myListPatch
});

export const deleteMyList = defineRoute({
  verb: 'delete',
  path: '/mylists/:myListId',
  responseStatus: 204,
  description:
    'Deletes the specified my list. Only the owner can edit a list. Making a private list public requires publishMyList.'
});

export const patchMyListItems = defineRoute({
  verb: 'patch',
  path: '/mylists/:myListId/items',
  description:
    'Adds items to or removes items from the specified my list. ' +
    'Only readable items may be added. Editors can remove readable items and the owner can remove any item.',
  request: myListItemsPatch,
  response: myListItemsPatched
});

export default defineRouteGroup({
  name: 'My Lists',
  description: 'Manages my lists.',
  routes: [
    route(getMyLists, handleSearch),
    route(getMyListMemberships, handleGetMemberships),
    route(getMyList, handleGet),
    route(postMyList, handlePost),
    route(patchMyList, handlePatchList),
    route(deleteMyList, handleDelete),
    route(patchMyListItems, handlePatchItems)
  ]
});
