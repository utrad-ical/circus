import useLoginUser from './useLoginUser.ts';

/** A plug-in the user can read, from the login information */
export const useAccessiblePlugin = (pluginId: string) =>
  useLoginUser().accessiblePlugins.find(
    p => p.pluginId === pluginId && p.roles.includes('readPlugin')
  )?.plugin;

/** A project the user can access, from the login information */
export const useAccessibleProject = (projectId: string) =>
  useLoginUser().accessibleProjects.find(p => p.projectId === projectId)
    ?.project;
