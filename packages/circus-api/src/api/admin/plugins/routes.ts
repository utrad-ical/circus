import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import {
  registerPlugin,
  runnerPluginPatch
} from '@utrad-ical/circus-api-schema/job-manager';
import { searchResultOf } from '../../../schemas/derive.ts';
import {
  handlePatch,
  handlePost,
  handleSearch,
  handleRunnerPatch
} from './index.ts';
import { pluginDoc, pluginPatch } from '@utrad-ical/circus-api-schema';

export const searchPlugins = defineRoute({
  verb: 'get',
  path: '/admin/plugins',
  description: 'Gets the list of available plug-ins.',
  requiredGlobalPrivilege: 'manageServer',
  response: searchResultOf(pluginDoc)
});

export const patchPlugin = defineRoute({
  verb: 'patch',
  path: '/admin/plugins/:pluginId',
  description:
    'Updates plugin definition. The ID and the type cannot be changed.',
  requiredGlobalPrivilege: 'manageServer',
  request: pluginPatch
});

export const patchRunnerPlugin = defineRoute({
  verb: 'patch',
  path: '/admin/plugins/:pluginId/runners/:runnerId',
  description:
    'Enables or disables new assignments of a plug-in to one runner.',
  requiredGlobalPrivilege: 'manageServer',
  request: runnerPluginPatch
});

export const postPlugin = defineRoute({
  verb: 'post',
  path: '/admin/plugins',
  description: 'Creates a new plug-in.',
  requiredGlobalPrivilege: 'manageServer',
  request: registerPlugin
});

export default defineRouteGroup({
  name: 'Plugin Administration',
  description: 'Manages CIRCUS CS Plug-ins',
  routes: [
    route(searchPlugins, handleSearch),
    route(patchPlugin, handlePatch),
    route(patchRunnerPlugin, handleRunnerPatch),
    route(postPlugin, handlePost)
  ]
});
