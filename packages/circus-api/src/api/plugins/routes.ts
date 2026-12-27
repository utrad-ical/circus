import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { handleGet, handleList } from './index.ts';
import { pluginDoc, plugins } from '@utrad-ical/circus-api-schema';

export const getPlugin = defineRoute({
  verb: 'get',
  path: '/plugins/:pluginId',
  description: 'Returns the definition of a plug-in you have read access to.',
  response: pluginDoc
});

export const getPlugins = defineRoute({
  verb: 'get',
  path: '/plugins',
  description: 'Lists plug-in versions you have read access to.',
  response: plugins
});

export default defineRouteGroup({
  name: 'Plugins',
  description: 'Fetches information about CIRCUS CS Plug-ins.',
  routes: [route(getPlugin, handleGet), route(getPlugins, handleList)]
});
