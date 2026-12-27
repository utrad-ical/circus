import { z } from 'zod';
import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import { handlePost } from './index.ts';
import { onetimeUrlCreate } from '@utrad-ical/circus-api-schema';

export const postOnetimeUrl = defineRoute({
  verb: 'post',
  path: '/admin/onetime-urls',
  responseStatus: 201,
  description: 'Issues a single-use login string for an enabled account.',
  requiredGlobalPrivilege: 'issueOnetime',
  request: onetimeUrlCreate,
  response: z.strictObject({
    onetimeString: z
      .string()
      .describe('Single-use login string for the requested user.')
  })
});

export default defineRouteGroup({
  name: 'One-Time URLs',
  description: 'Creates one-time sign-in links for external applications.',
  routes: [route(postOnetimeUrl, handlePost)]
});
