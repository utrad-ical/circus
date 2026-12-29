import { z } from 'zod';
import { dateField } from './formats.ts';

const ids = (description: string) => z.array(z.string()).describe(description);

/** The roles of a group in a project */
export const dbRoleNames = [
  'read',
  'edit',
  'moderate',
  'viewPersonalInfo'
] as const;

/** The roles of a group for a plug-in */
export const csRoleNames = [
  'readPlugin',
  'executePlugin',
  'manageJobs',
  'inputPersonalFeedback',
  'inputConsensualFeedback',
  'manageFeedback',
  'viewPersonalInfo'
] as const;

export const globalPrivilege = z.enum([
  'manageServer',
  'manageUsers',
  'issueOnetime',
  'personalInfoView',
  'issueAccessToken',
  'publishMyList'
]);

/** Membership in a group with any of these roles requires Manage Server to edit. */
export const isPrivilegedRole = (name: string) =>
  name === 'manageServer' || name === 'manageUsers' || name === 'issueOnetime';

export const hasGlobalPrivilege = (privileges: string[], required: string) =>
  privileges.includes(required) ||
  (required === 'manageUsers' && privileges.includes('manageServer'));

export const defaultGroupPrivileges = [
  'issueAccessToken',
  'publishMyList'
] as const;

export const domainPermissions = z.strictObject({
  domains: ids('Domains whose series members can read.'),
  writeDomains: ids('Domains where members can import images.'),
  downloadVolumeDomains: ids('Domains whose image volumes members can export.'),
  deleteDomains: ids('Domains where members can delete series.')
});

export const domainRoleNames = domainPermissions.keyof().options;

/** A group in the database */
export const groupDoc = z
  .strictObject({
    groupId: z.int().describe('Unique incremental group ID.'),
    groupName: z.string(),
    privileges: z.array(globalPrivilege),
    ...domainPermissions.shape,
    readProjects: ids('Project IDs that members can read.'),
    editProjects: ids(
      'Projects where members can edit annotations, attributes and tags.'
    ),
    viewPersonalInfoProjects: ids(
      'Project IDs where members can view personal information.'
    ),
    moderateProjects: ids(
      'Projects where members can create and delete cases and change their series.'
    ),
    readPlugin: ids('Plug-in IDs that members can read.'),
    executePlugin: ids('Plug-in IDs that members can execute.'),
    manageJobs: ids('Plug-in IDs whose jobs members can manage.'),
    inputConsensualFeedback: ids(
      'Plug-in IDs where members can input consensual feedback.'
    ),
    inputPersonalFeedback: ids(
      'Plug-in IDs where members can input personal feedback.'
    ),
    manageFeedback: ids('Plug-in IDs whose feedback members can manage.'),
    viewPersonalInfo: ids(
      'Plug-in IDs where members can view personal information.'
    ),
    createdAt: dateField(),
    updatedAt: dateField()
  })
  .describe('Represents a user group.');

export const assignableGroup = groupDoc
  .pick({ groupId: true, groupName: true })
  .extend({ privileged: z.boolean() });
export type AssignableGroup = z.input<typeof assignableGroup>;

const groupSettings = groupDoc.omit({
  groupId: true,
  createdAt: true,
  updatedAt: true
});

export const groupCreate = groupSettings.extend({
  privileges: groupSettings.shape.privileges.default([
    ...defaultGroupPrivileges
  ]),
  writeDomains: domainPermissions.shape.writeDomains.default([]),
  downloadVolumeDomains: domainPermissions.shape.downloadVolumeDomains.default(
    []
  ),
  deleteDomains: domainPermissions.shape.deleteDomains.default([])
});

export const groupPatch = groupSettings.partial();

export const permissionPatch = groupPatch.omit({
  groupName: true,
  privileges: true
});

export const permissionsUpdate = z.strictObject({
  groups: z
    .array(
      groupDoc.pick({ groupId: true, updatedAt: true }).extend({
        permissions: permissionPatch.refine(p => Object.keys(p).length > 0)
      })
    )
    .min(1)
});

export type PermissionPatch = z.input<typeof permissionPatch>;
export type PermissionsUpdate = z.input<typeof permissionsUpdate>;
