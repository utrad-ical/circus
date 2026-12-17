import { defaultPreferences } from '../../utils/preferenceUtils.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';

export const handleGet: RouteMiddleware<typeof routes.getPreferences> = () => {
  return async (ctx, json) => {
    return json({
      ...defaultPreferences(),
      ...ctx.var.user.preferences
    });
  };
};

export const handlePatch: RouteMiddleware<typeof routes.patchPreferences> = ({
  models
}) => {
  return async ctx => {
    const updates = ctx.req.valid('json');
    await models.user.modifyFields(
      ctx.var.user.userEmail,
      'preferences',
      updates
    );
    return ctx.body(null, 204);
  };
};
