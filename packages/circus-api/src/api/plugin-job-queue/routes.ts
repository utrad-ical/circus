import { z } from 'zod';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { searchResultOf } from '../../schemas/derive.ts';
import { handleGet } from './index.ts';
import { pluginJobView } from '@utrad-ical/circus-api-schema';

export const getQueue = defineRoute({
  verb: 'get',
  path: '/plugin-job-queue',
  query: z.strictObject({
    state: z
      .enum(['wait', 'processing', 'all'])
      .default('all')
      .describe('Return waiting jobs, processing jobs or both.'),
    page: z.int().positive().default(1).describe('One-based page number.'),
    limit: z.int().positive().default(20).describe('Number of jobs per page.')
  }),
  description:
    'Lists your queued and processing jobs by descending priority, then registration time.',
  response: searchResultOf(pluginJobView)
});

export default defineRouteGroup({
  name: 'Plugin Job Queue',
  description: 'Tracks jobs submitted by the current user.',
  routes: [route(getQueue, handleGet)]
});
