import type { z } from 'zod';
import {
  csRoleNames,
  dbRoleNames,
  domainRoleNames,
  type globalPrivilege
} from '@utrad-ical/circus-api-schema';

export { csRoleNames, dbRoleNames };
import * as mr from 'multi-integer-range';
import status from 'http-status';
import type { Models } from './interface.ts';
import { httpError } from './middleware/errorHandler.ts';
import type { SeriesEntry } from './typings/circus.ts';
import {
  isValidPartialVolumeDescriptor,
  partialVolumeDescriptorToArray
} from '@utrad-ical/circus-rs/server';

type DbRoleName = (typeof dbRoleNames)[number];

interface ProjectPrivilege {
  projectId: string;
  roles: DbRoleName[];
  project: any;
}

type CsRoleName = (typeof csRoleNames)[number];

interface PluginPrivilege {
  pluginId: string;
  roles: CsRoleName[];
  plugin: any;
}

export interface UserPrivilegeInfo extends Record<
  (typeof domainRoleNames)[number],
  string[]
> {
  globalPrivileges: string[];
  accessibleProjects: ProjectPrivilege[];
  accessiblePlugins: PluginPrivilege[];
}

/**
 * Calculates the set of privileges of the specified user.
 */
export const determineUserAccessInfo = async (models: Models, user: any) => {
  const globalPrivileges: { [priv: string]: boolean } = {};
  const permissions = {
    domains: new Set<string>(),
    writeDomains: new Set<string>(),
    downloadVolumeDomains: new Set<string>(),
    deleteDomains: new Set<string>()
  };
  const accessibleProjects: { [projectId: string]: ProjectPrivilege } = {};
  const accessiblePlugins: { [pluginId: string]: PluginPrivilege } = {};
  for (const groupId of user.groups) {
    const group = await models.group.findByIdOrFail(groupId);
    for (const priv of group.privileges) {
      globalPrivileges[priv] = true;
    }
    for (const role of domainRoleNames)
      for (const domain of group[role]) permissions[role].add(domain);
    for (const role of dbRoleNames) {
      for (const pId of group[`${role}Projects`]) {
        if (!(pId in accessibleProjects)) {
          accessibleProjects[pId] = {
            projectId: pId,
            roles: [],
            project: null
          };
        }
        if (accessibleProjects[pId].roles.indexOf(role) < 0) {
          accessibleProjects[pId].roles.push(role);
        }
      }
    }
    for (const role of csRoleNames) {
      for (const pId of group[`${role}`]) {
        if (!(pId in accessiblePlugins)) {
          accessiblePlugins[pId] = {
            pluginId: pId,
            roles: [],
            plugin: null
          };
        }
        if (accessiblePlugins[pId].roles.indexOf(role) < 0) {
          accessiblePlugins[pId].roles.push(role);
        }
      }
    }
  }
  for (const p in accessibleProjects) {
    const project = await models.project.findByIdOrFail(p);
    accessibleProjects[p].project = project;
  }
  for (const p in accessiblePlugins) {
    const plugin = await models.plugin.findByIdOrFail(p);
    delete plugin.disabledRunnerIds;
    accessiblePlugins[p].plugin = plugin;
  }
  return {
    domains: [...permissions.domains],
    writeDomains: [...permissions.writeDomains],
    downloadVolumeDomains: [...permissions.downloadVolumeDomains],
    deleteDomains: [...permissions.deleteDomains],
    globalPrivileges: Object.keys(globalPrivileges),
    accessibleProjects: Object.values(accessibleProjects),
    accessiblePlugins: Object.values(accessiblePlugins)
  } as UserPrivilegeInfo;
};

export const assertSeriesDomainAccess = (
  userPrivileges: Pick<UserPrivilegeInfo, 'domains'>,
  domain: string
) => {
  if (!userPrivileges.domains.includes(domain)) {
    throw httpError(status.FORBIDDEN, 'You cannot access this series.');
  }
};

export const assertVolumeDownload = (
  userPrivileges: UserPrivilegeInfo,
  domain: string
) => {
  if (!userPrivileges.downloadVolumeDomains.includes(domain))
    throw httpError(
      status.FORBIDDEN,
      'You do not have permission to download volumes from all selected domains.'
    );
};

export const assertCaseDomainAccess = (
  userPrivileges: UserPrivilegeInfo,
  domains: string[]
) => {
  if (
    !domains?.length ||
    !domains.every(d => userPrivileges.domains.includes(d))
  )
    throw httpError(
      status.FORBIDDEN,
      'You cannot access all domains of this case.'
    );
};

export const getAccessibleSeriesDomains = async (
  models: Models,
  userPrivileges: UserPrivilegeInfo,
  entries: { seriesUid: string }[],
  deniedMessage = 'You cannot access all referenced series.'
) => {
  const uids = new Set(entries.map(s => s.seriesUid));
  const series = await models.series.aggregate([
    {
      $match: {
        seriesUid: { $in: [...uids] },
        domain: { $in: userPrivileges.domains }
      }
    },
    { $project: { _id: 0, domain: 1 } }
  ]);
  if (!uids.size || series.length !== uids.size)
    throw httpError(status.FORBIDDEN, deniedMessage);
  return [...new Set<string>(series.map(s => s.domain))];
};

/**
 * Check domain and image range for each series.
 * Each series is locked during registration so it cannot be
 * accidentally deleted. A read-only preview skips the locks.
 * @param models Session-enabled Models object
 */
export const fetchAndLockAccessibleSeries = async (
  models: Models, // requires a session when locking
  userPrivileges: Pick<UserPrivilegeInfo, 'domains'>,
  series: SeriesEntry[],
  withLock = true
) => {
  const seriesData: any[] = [];

  for (const seriesEntry of series) {
    const { seriesUid, partialVolumeDescriptor } = seriesEntry;
    const item = await models.series.findById(seriesUid, { withLock });
    if (!item) {
      throw httpError(status.BAD_REQUEST, 'Nonexistent series.');
    }
    assertSeriesDomainAccess(userPrivileges, item.domain);
    if (!isValidPartialVolumeDescriptor(partialVolumeDescriptor)) {
      throw httpError(status.BAD_REQUEST, 'Invalid image range.');
    }
    const partialImages = partialVolumeDescriptorToArray(
      partialVolumeDescriptor
    );
    if (
      partialImages.length === 0 ||
      !mr.has(mr.initialize(item.images), mr.normalize(partialImages))
    ) {
      throw httpError(status.BAD_REQUEST, 'Specified range is invalid.');
    }
    seriesData.push({ ...item, partialVolumeDescriptor });
  }

  return seriesData;
};

export const globalPrivileges = (): {
  privilege: z.output<typeof globalPrivilege>;
  caption: string;
}[] => [
  { privilege: 'manageServer', caption: 'Manage Server' },
  { privilege: 'manageUsers', caption: 'Manage Users' },
  { privilege: 'issueOnetime', caption: 'Issue Onetime URL' },
  { privilege: 'personalInfoView', caption: 'View Personal Info' },
  { privilege: 'issueAccessToken', caption: 'Issue Access Token' },
  { privilege: 'publishMyList', caption: 'Publish My List' }
];
