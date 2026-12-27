import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import { jobRunners } from '@utrad-ical/circus-api-schema/job-manager';

export const getJobRunners = defineRoute({
  verb: 'get',
  path: '/admin/job-runners',
  description: 'Lists configured job runners and their CAD images.',
  requiredGlobalPrivilege: 'manageServer',
  response: jobRunners
});

export default defineRouteGroup({
  internal: true,
  name: 'Job Runners',
  routes: [
    route(
      getJobRunners,
      ({ jobManager }) =>
        async (_, json) =>
          json(
            jobManager.runners().map(({ plugins, ...runner }) => ({
              ...runner,
              plugins: plugins.map(({ pluginId, manifest, enabled }) => ({
                pluginId,
                enabled,
                pluginName: manifest.pluginName,
                version: manifest.version
              }))
            }))
          )
    )
  ]
});
