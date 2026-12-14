import { httpError } from '../../middleware/errorHandler.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';

export const handleGet: RouteMiddleware<typeof routes.getPlugin> = () => {
  return async (ctx, json) => {
    const pluginId = ctx.req.param().pluginId;
    const access = ctx.var.userPrivileges.accessiblePlugins.find(
      p => p.roles.includes('readPlugin') && p.pluginId === pluginId
    );
    if (!access)
      throw httpError(403, 'You do not have permission to get this plugin.');
    return json(access.plugin);
  };
};

export const handleList: RouteMiddleware<typeof routes.getPlugins> = () => {
  return async (ctx, json) => {
    const plugins = ctx.var.userPrivileges.accessiblePlugins
      .filter(p => p.roles.includes('readPlugin'))
      .map(p => p.plugin);
    return json(plugins);
  };
};
