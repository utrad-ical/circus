import {
  myListIndicator,
  myListResourceType,
  type MyListResourceType
} from '@utrad-ical/circus-api-schema';
import { httpError } from '../../middleware/errorHandler.ts';
import status from 'http-status';
import type { Models } from '../../interface.ts';

type MyList = Awaited<ReturnType<Models['myList']['findByIdOrFail']>>;
import {
  assertCaseDomainAccess,
  assertSeriesDomainAccess,
  getAccessibleSeriesDomains,
  type UserPrivilegeInfo
} from '../../privilegeUtils.ts';
import loadMyList, { sharedMyListFilter } from '../../mylist/loadMyList.ts';
import type {
  CircusContext,
  RouteMiddleware
} from '../../typings/middlewares.ts';
import generateUniqueId from '../../utils/generateUniqueId.ts';
import type * as routes from './routes.ts';

/** Returns a my list as the API shows it, without the owner and the items */
export const toUserMyList = (list: MyList) => {
  const { myListId, resourceType, name, editors, createdAt } = list;
  return {
    myListId,
    resourceType,
    name,
    indicator: list.indicator ?? 'star',
    public: list.public,
    editors,
    createdAt
  };
};

/** Returns the my lists owned by the user, highest priority first, then oldest first */
export const findMyListsOf = async (models: Models, userEmail: string) =>
  (
    await models.myList.findAll(
      { ownerEmail: userEmail },
      { sort: { createdAt: 1 } }
    )
  )
    .map(toUserMyList)
    .sort(
      (a, b) =>
        myListIndicator.options.indexOf(b.indicator) -
        myListIndicator.options.indexOf(a.indicator)
    );

export const handleSearch: RouteMiddleware<typeof routes.getMyLists> = ({
  models
}) => {
  return async (ctx, json) => {
    return json(await findMyListsOf(models, ctx.var.user.userEmail));
  };
};

export const handleGetMemberships: RouteMiddleware<
  typeof routes.getMyListMemberships
> = ({ models }) => {
  return async (ctx, json) => {
    const { resourceType, resourceId } = ctx.req.param();
    if (!myListResourceType.safeParse(resourceType).success)
      throw httpError(400, 'Invalid resource type.');
    const { scope = 'owned' } = ctx.var.query;
    if (scope !== 'owned' && scope !== 'shared')
      throw httpError(400, 'Invalid list scope.');
    const lists = await models.myList.aggregate([
      {
        $match: {
          ...(scope === 'shared'
            ? sharedMyListFilter(ctx.var.user)
            : { ownerEmail: ctx.var.user.userEmail }),
          resourceType,
          'items.resourceId': resourceId
        }
      },
      { $project: { _id: 0, myListId: 1 } }
    ]);
    return json(lists.map(list => list.myListId));
  };
};

export const handleGet: RouteMiddleware<typeof routes.getMyList> = ({
  models
}) => {
  return async (ctx, json) => {
    const { list, readable } = await loadMyList(
      ctx,
      models,
      ctx.req.param().myListId
    );
    if (!readable)
      throw httpError(403, 'You cannot read the items of this my list.');
    return json({
      ...toUserMyList(list),
      resourceIds: list.items.map(item => item.resourceId)
    });
  };
};

const checkPublish = (ctx: CircusContext) => {
  if (!ctx.var.userPrivileges.globalPrivileges.includes('publishMyList'))
    throw httpError(403, 'You cannot make a list public.');
};

export const handlePost: RouteMiddleware<typeof routes.postMyList> = ({
  models
}) => {
  return async (ctx, json) => {
    if (ctx.req.valid('json').public) checkPublish(ctx);
    const myListId = generateUniqueId();
    await models.myList.insert({
      myListId,
      ownerEmail: ctx.var.user.userEmail,
      ...ctx.req.valid('json'),
      editors: [],
      items: []
    });
    return json({ myListId }, status.CREATED);
  };
};

export const handlePatchList: RouteMiddleware<typeof routes.patchMyList> = ({
  transactionManager
}) => {
  // Changes the attributes of a my list (the name, etc.), not the items
  return async ctx => {
    await transactionManager.withTransaction(async models => {
      const { list, isOwner } = await loadMyList(
        ctx,
        models,
        ctx.req.param().myListId,
        { withLock: true }
      );
      if (!isOwner)
        throw httpError(403, 'You cannot edit a my list you do not own');
      const { editors, public: makePublic } = ctx.req.valid('json');
      if (makePublic && !list.public) checkPublish(ctx);
      for (const editor of editors ?? []) {
        if (editor.type === 'user') {
          const doc = await models.user.findById(editor.userEmail);
          if (!doc) throw httpError(400, 'Invalid email address is included');
        } else {
          const existing = list.editors.some(
            e => e.type === 'group' && e.groupId === editor.groupId
          );
          if (existing) continue;
          if (
            !ctx.var.userPrivileges.globalPrivileges.includes('manageServer') &&
            !ctx.var.user.groups.includes(editor.groupId)
          )
            throw httpError(
              403,
              'You can only share with groups you belong to.'
            );
          const doc = await models.group.findById(editor.groupId);
          if (!doc) throw httpError(400, 'Invalid group ID is included');
        }
      }
      await models.myList.modifyOne(list.myListId, ctx.req.valid('json'));
    });
    return ctx.body(null, 204);
  };
};

export const handleDelete: RouteMiddleware<typeof routes.deleteMyList> = ({
  models
}) => {
  return async ctx => {
    const { list, isOwner } = await loadMyList(
      ctx,
      models,
      ctx.req.param().myListId
    );
    if (!isOwner)
      throw httpError(403, 'You cannot delete a my list you do not own');
    await models.myList.deleteOne({ myListId: list.myListId });
    return ctx.body(null, 204);
  };
};

const checkItemAccess = async (
  models: Models,
  privileges: UserPrivilegeInfo,
  type: MyListResourceType,
  ids: string[],
  withLock: boolean
) => {
  const inputs: { seriesUid: string }[] = [];
  for (const id of ids) {
    if (type === 'series') {
      const series = await models.series.findByIdOrFail(id, { withLock });
      assertSeriesDomainAccess(privileges, series.domain);
    } else if (type === 'clinicalCases') {
      const doc = await models.clinicalCase.findByIdOrFail(id, { withLock });
      if (
        !privileges.accessibleProjects.some(
          p => p.projectId === doc.projectId && p.roles.includes('read')
        )
      )
        throw httpError(403, 'You cannot read this case.');
      assertCaseDomainAccess(privileges, doc.domains);
    } else {
      const job = await models.pluginJob.findByIdOrFail(id, { withLock });
      if (
        !privileges.accessiblePlugins.some(
          p => p.pluginId === job.pluginId && p.roles.includes('readPlugin')
        ) ||
        !job.series.length
      )
        throw httpError(403, 'You cannot read this job.');
      inputs.push(...job.series);
    }
  }
  if (inputs.length)
    await getAccessibleSeriesDomains(models, privileges, inputs);
};

export const handlePatchItems: RouteMiddleware<
  typeof routes.patchMyListItems
> = ({ transactionManager }) => {
  return async (ctx, json) => {
    const changedCount = await transactionManager.withTransaction(
      async models => {
        const { resourceIds, operation } = ctx.req.valid('json');
        const now = new Date();
        const { list, editable, isOwner } = await loadMyList(
          ctx,
          models,
          ctx.req.param().myListId,
          { withLock: true }
        );
        if (!editable)
          throw httpError(403, 'You cannot edit the items of this my list.');

        const ids = new Set(resourceIds);
        const items = new Map(list.items.map(item => [item.resourceId, item]));
        if (operation === 'add') {
          await checkItemAccess(
            models,
            ctx.var.userPrivileges,
            list.resourceType,
            [...ids],
            true
          );
          for (const resourceId of ids) {
            if (!items.has(resourceId))
              items.set(resourceId, { resourceId, createdAt: now });
          }
        } else {
          const removing = [...ids].filter(id => items.has(id));
          if (!isOwner)
            await checkItemAccess(
              models,
              ctx.var.userPrivileges,
              list.resourceType,
              removing,
              false
            );
          for (const id of removing) items.delete(id);
        }
        const changedCount = Math.abs(items.size - list.items.length);
        if (items.size > 1000)
          throw httpError(400, 'The number of items cannot exceed 1000');
        if (changedCount > 0)
          await models.myList.modifyOne(list.myListId, {
            items: [...items.values()]
          });
        return changedCount;
      }
    );
    return json({ changedCount });
  };
};
