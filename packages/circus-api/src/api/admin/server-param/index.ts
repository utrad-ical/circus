import { settingsKey } from '../../../auto-run/settings.ts';
import { httpError } from '../../../middleware/errorHandler.ts';
import type { RouteMiddleware } from '../../../typings/middlewares.ts';
import type * as routes from './routes.ts';

// Auto Run has its own schema and optimistic concurrency checks.
const checkKey = (key: string) => {
  if (key === settingsKey)
    throw httpError(400, 'Use /admin/auto-run for Auto Run settings.');
};

export const handleSearch: RouteMiddleware<typeof routes.getServerParams> = ({
  models
}) => {
  return async (ctx, json) => {
    const params = await models.serverParam.findAll({
      key: { $ne: settingsKey }
    });
    const results: { [key: string]: unknown } = {};
    params.forEach(p => (results[p.key] = p.value));
    return json(results);
  };
};

export const handleGet: RouteMiddleware<typeof routes.getServerParam> = ({
  models
}) => {
  return async (ctx, json) => {
    const key = ctx.req.param().key;
    checkKey(key);
    const param = await models.serverParam.findByIdOrFail(key);
    return json(param.value);
  };
};

export const handlePutOne: RouteMiddleware<typeof routes.putServerParam> = ({
  models
}) => {
  return async ctx => {
    const key = ctx.req.param().key;
    checkKey(key);
    const value = ctx.req.valid('json');
    await models.serverParam.upsert(key, { value });
    return ctx.body(null, 204); // No Content
  };
};

export const handlePutAll: RouteMiddleware<typeof routes.putServerParams> = ({
  models
}) => {
  return async ctx => {
    const values = ctx.req.valid('json');
    Object.keys(values).forEach(checkKey);
    for (const key in values) {
      await models.serverParam.upsert(key, { value: values[key] });
    }
    return ctx.body(null, 204); // No Content
  };
};
