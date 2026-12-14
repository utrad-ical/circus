import { httpError } from '../../middleware/errorHandler.ts';
import fs from 'node:fs/promises';
import httpStatus from 'http-status';
import path from 'path';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';

export const handleGet: RouteMiddleware<typeof routes.getPluginDisplay> = ({
  pluginCachePath,
  models
}) => {
  return async ctx => {
    const { pluginId, path: requestPath } = ctx.req.param();
    if (
      !/^[a-z0-9]+$/.test(pluginId) ||
      requestPath.split(/[\\/]/).includes('..')
    )
      throw httpError(httpStatus.NOT_FOUND);
    await models.plugin.findByIdOrFail(pluginId);
    const file = path.join(pluginCachePath, pluginId, 'displays', requestPath);
    try {
      return ctx.body(await fs.readFile(file, 'utf8'), 200, {
        'Content-Type': 'text/javascript; charset=utf-8'
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === 'ENOENT' ||
          error.code === 'EISDIR' ||
          error.code === 'ENOTDIR')
      )
        throw httpError(httpStatus.NOT_FOUND);
      throw error;
    }
  };
};
