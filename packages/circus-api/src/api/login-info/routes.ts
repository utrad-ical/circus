import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { loginInfo, loginInfoFull } from '@utrad-ical/circus-api-schema';
import { handleGet, handleGetFull } from './index.ts';

export const getLoginInfo = defineRoute({
  verb: 'get',
  path: '/login-info',
  description:
    'Returns the email address and login ID of the authenticated user.',
  response: loginInfo
});

export const getLoginInfoFull = defineRoute({
  verb: 'get',
  path: '/login-info/full',
  internal: true,
  description:
    'Returns the full information of the current user, including the privileges.',
  response: loginInfoFull
});

export default defineRouteGroup({
  name: 'Login Info',
  description: 'Returns information regarding the current user.',
  routes: [
    route(getLoginInfo, handleGet),
    route(getLoginInfoFull, handleGetFull)
  ]
});
