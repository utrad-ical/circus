import { z } from 'zod';
import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import { searchResultOf } from '../../../schemas/derive.ts';
import {
  assignableGroup,
  userCreate,
  userDoc,
  userForAdmin,
  userPatch
} from '@utrad-ical/circus-api-schema';
import {
  handleAssignableGroups,
  handleGet,
  handlePatch,
  handlePost,
  handleSearch
} from './index.ts';

export const getAssignableGroups = defineRoute({
  verb: 'get',
  path: '/admin/assignable-groups',
  description: 'Lists the groups the current user can assign to accounts.',
  requiredGlobalPrivilege: 'manageUsers',
  response: z.array(assignableGroup)
});

export const getUsers = defineRoute({
  verb: 'get',
  path: '/admin/users',
  description: 'Retrieves the list of users.',
  requiredGlobalPrivilege: 'manageUsers',
  response: searchResultOf(userForAdmin)
});

export const getUser = defineRoute({
  verb: 'get',
  path: '/admin/users/:userEmail',
  description: 'Retrieves the specified user.',
  requiredGlobalPrivilege: 'manageUsers',
  response: userForAdmin
});

export const patchUser = defineRoute({
  verb: 'patch',
  path: '/admin/users/:userEmail',
  description: 'Updates the specified user.',
  requiredGlobalPrivilege: 'manageUsers',
  request: userPatch
});

export const postUser = defineRoute({
  verb: 'post',
  path: '/admin/users',
  description: 'Creates a new user.',
  requiredGlobalPrivilege: 'manageUsers',
  request: userCreate,
  response: userDoc.pick({ userEmail: true })
});

export default defineRouteGroup({
  internal: true,
  name: 'User Administration',
  description: 'Manages login users.',
  routes: [
    route(getAssignableGroups, handleAssignableGroups),
    route(getUsers, handleSearch),
    route(getUser, handleGet),
    route(patchUser, handlePatch),
    route(postUser, handlePost)
  ]
});
