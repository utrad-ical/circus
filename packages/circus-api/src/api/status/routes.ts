import { z } from 'zod';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { handleGet } from './index.ts';

export const getStatus = defineRoute({
  verb: 'get',
  path: '/status',
  description: 'Checks whether the API server is running.',
  noAuthentication: true,
  response: z.strictObject({
    status: z.literal('running').describe('The API server is responding.')
  })
});

export default defineRouteGroup({
  name: 'Status',
  description: 'Returns the API server status.',
  routes: [route(getStatus, handleGet)]
});
