import status from 'http-status';
import { isPrivilegedRole } from '@utrad-ical/circus-api-schema';
import type { Models } from '../../../interface.ts';
import { httpError } from '../../../middleware/errorHandler.ts';
import type {
  CircusContext,
  RouteMiddleware
} from '../../../typings/middlewares.ts';
import { hashPassword } from '../../../utils/password.ts';
import { defaultPreferences } from '../../../utils/preferenceUtils.ts';
import performSearch from '../../performSearch.ts';
import type * as routes from './routes.ts';

const removePassword = <T extends { password: string }>(user: T) => {
  const { password, ...rest } = user;
  return rest;
};

const isServerAdmin = (ctx: CircusContext) =>
  ctx.var.userPrivileges.globalPrivileges.includes('manageServer');

const assignableGroups = async (models: Models, admin: boolean) => {
  const groups = await models.group.findAll({}, { sort: { groupId: 1 } });
  return groups
    .map(({ groupId, groupName, privileges }) => ({
      groupId,
      groupName,
      privileged: privileges.some(isPrivilegedRole)
    }))
    .filter(group => admin || !group.privileged);
};

export const handleAssignableGroups: RouteMiddleware<
  typeof routes.getAssignableGroups
> =
  ({ models }) =>
  async (ctx, json) =>
    json(await assignableGroups(models, isServerAdmin(ctx)));

export const handleSearch: RouteMiddleware<typeof routes.getUsers> = ({
  models
}) => {
  return async (ctx, json) => {
    const filter: Record<string, unknown> = {};
    if (!isServerAdmin(ctx)) {
      const groups = await assignableGroups(models, false);
      // Include users with no memberships, but exclude unknown groups before pagination.
      filter.groups = {
        $type: 'array',
        $not: { $elemMatch: { $nin: groups.map(g => g.groupId) } }
      };
    }
    return json(
      await performSearch(models.user, filter, ctx, {
        transform: removePassword,
        defaultSort: { createdAt: -1 }
      })
    );
  };
};

const checkMemberships = async (
  models: Models,
  groupIds: number[],
  withLock: boolean
) => {
  for (const groupId of new Set(groupIds)) {
    const group = await models.group.findById(groupId, { withLock });
    if (!group || group.privileges.some(isPrivilegedRole))
      throw httpError(
        status.FORBIDDEN,
        'Only a server administrator can manage accounts in these groups.'
      );
  }
};

export const handleGet: RouteMiddleware<typeof routes.getUser> = ({
  models
}) => {
  return async (ctx, json) => {
    const user = await models.user.findByIdOrFail(ctx.req.param().userEmail);
    if (!isServerAdmin(ctx)) await checkMemberships(models, user.groups, false);
    return json(removePassword(user));
  };
};

export const handlePatch: RouteMiddleware<typeof routes.patchUser> = ({
  transactionManager
}) => {
  return async ctx => {
    const email = ctx.req.param().userEmail;
    const { password, ...updating } = ctx.req.valid('json');
    const patch = {
      ...updating,
      ...(password ? { password: hashPassword(password) } : {})
    };
    await transactionManager.withTransaction(async models => {
      if (!isServerAdmin(ctx)) {
        const current = await models.user.findByIdOrFail(email);
        // Lock both sets of groups so a concurrent privilege change cannot bypass the check.
        await checkMemberships(
          models,
          [...current.groups, ...(updating.groups ?? [])],
          true
        );
      }
      await models.user.modifyOne(email, patch);
    });
    return ctx.body(null, 204);
  };
};

export const handlePost: RouteMiddleware<typeof routes.postUser> = ({
  transactionManager
}) => {
  return async (ctx, json) => {
    const { password, preferences, ...rest } = ctx.req.valid('json');
    const user = {
      ...rest,
      preferences: { ...defaultPreferences(), ...preferences },
      password: hashPassword(password),
      lastLoginTime: new Date(0),
      lastLoginIp: ''
    };
    await transactionManager.withTransaction(async models => {
      if (!isServerAdmin(ctx))
        await checkMemberships(models, user.groups, true);
      await models.user.insert(user);
    });
    return json({ userEmail: rest.userEmail }, status.CREATED);
  };
};
