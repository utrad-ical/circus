import type { RouteMiddleware } from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';
import { sharedMyListFilter } from '../../mylist/loadMyList.ts';
import { findMyListsOf, toUserMyList } from '../mylists/index.ts';

export const handleGet: RouteMiddleware<typeof routes.getLoginInfo> = () => {
  return async (ctx, json) => {
    const user = ctx.var.user;
    return json({
      userEmail: user.userEmail,
      loginId: user.loginId
    });
  };
};

export const handleGetFull: RouteMiddleware<typeof routes.getLoginInfoFull> = ({
  models,
  dicomImageServerUrl
}) => {
  return async (ctx, json) => {
    const { password, ...user } = ctx.var.user;
    const admin =
      ctx.var.userPrivileges.globalPrivileges.includes('manageServer');
    const sharingGroups = (
      await models.group.findAll(admin ? {} : { groupId: { $in: user.groups } })
    ).map(({ groupId, groupName }) => ({ groupId, groupName }));
    const groups = sharingGroups
      .filter(g => user.groups.includes(g.groupId))
      .map(g => g.groupName);
    const defaultDomainValue = (
      await models.serverParam.findById('defaultDomain')
    )?.value;
    const defaultDomain =
      typeof defaultDomainValue === 'string' &&
      ctx.var.userPrivileges.writeDomains.includes(defaultDomainValue)
        ? defaultDomainValue
        : null;

    const sharedMyLists = (
      await models.myList.findAll(sharedMyListFilter(user), {
        sort: { createdAt: 1 }
      })
    ).map(list => ({
      owner: list.ownerEmail,
      sharedMyList: toUserMyList(list)
    }));
    const myLists = await findMyListsOf(models, user.userEmail);

    return json({
      ...user,
      ...ctx.var.userPrivileges,
      groups,
      sharingGroups,
      defaultDomain,
      myLists,
      sharedMyLists,
      dicomImageServer: dicomImageServerUrl
    });
  };
};
