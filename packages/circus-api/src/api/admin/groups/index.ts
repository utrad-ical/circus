import { httpError } from '../../../middleware/errorHandler.ts';
import {
  csRoleNames,
  dbRoleNames,
  domainRoleNames,
  type Group,
  type PermissionPatch
} from '@utrad-ical/circus-api-schema';
import status from 'http-status';
import { globalPrivileges } from '../../../privilegeUtils.ts';
import { checkNewDomains } from '../../../domains.ts';
import type { RouteMiddleware } from '../../../typings/middlewares.ts';
import type * as routes from './routes.ts';
import performSearch from '../../performSearch.ts';

export const handleSearch: RouteMiddleware<typeof routes.getGroups> = ({
  models
}) => {
  return async (ctx, json) => {
    return json(
      await performSearch(models.group, {}, ctx, {
        defaultSort: { groupId: 1 },
        allowUnlimited: true
      })
    );
  };
};

export const handleGet: RouteMiddleware<typeof routes.getGroup> = ({
  models
}) => {
  return async (ctx, json) => {
    const groupId = parseInt(ctx.req.param().groupId);
    const group = await models.group.findByIdOrFail(groupId);
    return json(group);
  };
};

const checkPermissions = (group: Pick<Group, keyof PermissionPatch>) => {
  const check = (
    prerequisite: keyof PermissionPatch,
    keys: readonly (keyof PermissionPatch)[]
  ) => {
    const allowed = new Set(group[prerequisite]);
    for (const key of keys) {
      if (key === prerequisite) continue;
      const missing = group[key].filter(id => !allowed.has(id));
      if (missing.length)
        throw httpError(
          400,
          `All items with ${key} must have ${prerequisite}. Inconsistent IDs: ${missing.join(', ')}`
        );
    }
  };
  check('domains', ['writeDomains', 'downloadVolumeDomains']);
  check('writeDomains', ['deleteDomains']);
  check('readPlugin', csRoleNames);
  check('editProjects', ['moderateProjects']);
  check(
    'readProjects',
    dbRoleNames.map(role => `${role}Projects` as const)
  );
};

const newDomains = (
  group: Pick<Group, (typeof domainRoleNames)[number]>,
  patch: PermissionPatch
) =>
  domainRoleNames.flatMap(role =>
    (patch[role] ?? []).filter(name => !group[role].includes(name))
  );

export const handlePatch: RouteMiddleware<typeof routes.patchGroup> = ({
  transactionManager
}) => {
  return async ctx => {
    const groupId = parseInt(ctx.req.param().groupId);
    const patch = ctx.req.valid('json');
    await transactionManager.withTransaction(async models => {
      const group = await models.group.findByIdOrFail(groupId);
      checkPermissions({ ...group, ...patch });
      await checkNewDomains(models, newDomains(group, patch));
      await models.group.modifyOne(groupId, patch);
    });
    return ctx.body(null, 204);
  };
};

export const handlePermissions: RouteMiddleware<
  typeof routes.patchPermissions
> = ({ transactionManager }) => {
  return async ctx => {
    const { groups } = ctx.req.valid('json');
    if (new Set(groups.map(g => g.groupId)).size !== groups.length)
      throw httpError(400, 'Duplicate group in permission update.');

    await transactionManager.withTransaction(async models => {
      const domains = new Set<string>();
      const plugins = new Set<string>();
      const projects = new Set<string>();
      for (const { groupId, updatedAt, permissions } of groups) {
        const group = await models.group.findByIdOrFail(groupId);
        if (group.updatedAt.getTime() !== updatedAt.getTime())
          throw httpError(
            409,
            'Group settings have changed. Reload the page and review your changes.'
          );
        checkPermissions({ ...group, ...permissions });
        // A replacement list can retain old IDs that the grid cannot display.
        for (const name of newDomains(group, permissions)) domains.add(name);
        for (const id of permissions.readPlugin ?? [])
          if (!group.readPlugin.includes(id)) plugins.add(id);
        for (const id of permissions.readProjects ?? [])
          if (!group.readProjects.includes(id)) projects.add(id);
        await models.group.modifyOne(groupId, permissions);
      }
      // Check each new target once for the entire batch.
      await checkNewDomains(models, [...domains]);
      if (
        plugins.size &&
        (await models.plugin.findAll({ pluginId: { $in: [...plugins] } }))
          .length !== plugins.size
      )
        throw httpError(400, 'Unknown plug-in in permission update.');
      if (
        projects.size &&
        (await models.project.findAll({ projectId: { $in: [...projects] } }))
          .length !== projects.size
      )
        throw httpError(400, 'Unknown project in permission update.');
    });
    return ctx.body(null, 204);
  };
};

export const handlePost: RouteMiddleware<typeof routes.postGroup> = ({
  models,
  transactionManager
}) => {
  return async (ctx, json) => {
    const group = ctx.req.valid('json');
    checkPermissions(group);
    const groupId = await models.group.newSequentialId();
    await transactionManager.withTransaction(async models => {
      await checkNewDomains(models, group.domains);
      await models.group.insert({ ...group, groupId });
    });
    return json({ groupId }, status.CREATED);
  };
};

export const listGlobalPrivileges: RouteMiddleware<
  typeof routes.getGlobalPrivileges
> = () => {
  return async (ctx, json) => {
    return json(globalPrivileges());
  };
};
