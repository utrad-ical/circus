import type { LoginInfoFull } from '@utrad-ical/circus-api-schema';

type AccessibleProject = LoginInfoFull['accessibleProjects'][number];

export const canEditCases = (project: AccessibleProject) =>
  project.roles.includes('read') && project.roles.includes('edit');

export const canModerateCases = (project: AccessibleProject) =>
  canEditCases(project) && project.roles.includes('moderate');

export const canExecuteJobs = (
  plugin: LoginInfoFull['accessiblePlugins'][number]
) =>
  plugin.roles.includes('readPlugin') && plugin.roles.includes('executePlugin');
