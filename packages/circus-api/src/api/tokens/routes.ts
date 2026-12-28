import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { searchResultOf } from '../../schemas/derive.ts';
import { handleDelete, handleGet, handlePost } from './index.ts';
import {
  permanentToken,
  tokenCreate,
  tokenCreated
} from '@utrad-ical/circus-api-schema';

export const getTokens = defineRoute({
  verb: 'get',
  path: '/tokens',
  description: 'Retrieves the list of permanent access tokens.',
  response: searchResultOf(permanentToken)
});

export const postToken = defineRoute({
  verb: 'post',
  path: '/tokens',
  description: 'Creates a new permanent access token.',
  requiredGlobalPrivilege: 'issueAccessToken',
  request: tokenCreate,
  response: tokenCreated
});

export const deleteToken = defineRoute({
  verb: 'delete',
  path: '/tokens/:tokenId',
  description: 'Deletes the specified permanent access token.'
});

export default defineRouteGroup({
  internal: true,
  name: 'Permanent API Tokens',
  description: 'Retreive information about permanent API tokens.',
  routes: [
    route(getTokens, handleGet),
    route(postToken, handlePost),
    route(deleteToken, handleDelete)
  ]
});
