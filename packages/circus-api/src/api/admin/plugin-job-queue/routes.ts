import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import { searchResultOf } from '../../../schemas/derive.ts';
import { handleGet, handlePatch } from './index.ts';
import {
  adminJobQueuePatch,
  pluginJobView
} from '@utrad-ical/circus-api-schema';

export const getQueue = defineRoute({
  verb: 'get',
  path: '/admin/plugin-job-queue',
  description: 'Returns plugin job queue.',
  requiredGlobalPrivilege: 'manageServer',
  response: searchResultOf(pluginJobView)
});

export const patchQueuedJob = defineRoute({
  verb: 'patch',
  path: '/admin/plugin-job-queue/:jobId',
  description:
    'Cancels a job, changes its priority or stops tracking an unreachable execution.',
  requiredGlobalPrivilege: 'manageServer',
  request: adminJobQueuePatch
});

export default defineRouteGroup({
  internal: true,
  name: 'Plugin Job Queue Administration',
  description: 'Returns job queue.',
  routes: [route(getQueue, handleGet), route(patchQueuedJob, handlePatch)]
});
