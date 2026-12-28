import type { LoginInfoFull } from '@utrad-ical/circus-api-schema';

export const canWriteCases = (
  project: LoginInfoFull['accessibleProjects'][number]
) => project.roles.includes('read') && project.roles.includes('write');

export const canExecuteJobs = (
  plugin: LoginInfoFull['accessiblePlugins'][number]
) =>
  plugin.roles.includes('readPlugin') && plugin.roles.includes('executePlugin');
