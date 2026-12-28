// The data read through TanStack Query, shared by the loaders and the pages.
// Errors are shown by the pages or the router, not by `api()`.
import { queryOptions } from '@tanstack/react-query';
import type {
  AssignableGroup,
  AutoRule,
  AutoRunView,
  CaseDetail,
  GlobalPrivileges,
  Group,
  MyListResourceType,
  MyListWithItems,
  PermanentToken,
  Plugin,
  PluginJob,
  Project,
  SearchResponse,
  Series,
  UserPreferences,
  UserPublic
} from '@utrad-ical/circus-api-schema';
import type { JobRunners } from '@utrad-ical/circus-api-schema/job-manager';
import { api } from '#utils/api.ts';

const get = <T>(path: string, signal: AbortSignal) =>
  api<T>(path, { handleErrors: true }, signal);

export const seriesQuery = (seriesUid: string) =>
  queryOptions({
    queryKey: ['series', seriesUid],
    queryFn: ({ signal }) => get<Series>(`series/${seriesUid}`, signal)
  });

export const myListQuery = (myListId: string) =>
  queryOptions({
    queryKey: ['mylists', myListId],
    queryFn: ({ signal }) => get<MyListWithItems>(`mylists/${myListId}`, signal)
  });

export const myListMembershipsQuery = (
  resourceType: MyListResourceType,
  resourceId: string,
  scope: 'owned' | 'shared' = 'owned'
) =>
  queryOptions({
    queryKey: ['my-list-memberships', resourceType, resourceId, scope],
    queryFn: ({ signal }) =>
      get<string[]>(
        `mylists/containing/${resourceType}/${resourceId}${scope === 'shared' ? '?scope=shared' : ''}`,
        signal
      )
  });

/** A case with all its revisions */
export const caseQuery = (caseId: string) =>
  queryOptions({
    queryKey: ['cases', caseId],
    queryFn: ({ signal }) => get<CaseDetail>(`cases/${caseId}`, signal)
  });

/** A plug-in job with its feedback */
export const pluginJobQuery = (jobId: string) =>
  queryOptions({
    queryKey: ['plugin-jobs', jobId],
    queryFn: ({ signal }) => get<PluginJob>(`plugin-jobs/${jobId}`, signal)
  });

/** A plug-in, which hardly changes while the app is open */
export const pluginQuery = (pluginId: string) =>
  queryOptions({
    queryKey: ['plugins', pluginId],
    queryFn: ({ signal }) => get<Plugin>(`plugins/${pluginId}`, signal),
    staleTime: Infinity
  });

/** A user shown by name, which hardly changes while the app is open */
export const userQuery = (userEmail: string) =>
  queryOptions({
    queryKey: ['users', userEmail],
    queryFn: ({ signal }) => get<UserPublic>(`users/${userEmail}`, signal),
    staleTime: Infinity
  });

export const tokensQuery = () =>
  queryOptions({
    queryKey: ['tokens'],
    queryFn: async ({ signal }) =>
      (await get<SearchResponse<PermanentToken>>('tokens', signal)).items
  });

export const preferencesQuery = () =>
  queryOptions({
    queryKey: ['preferences'],
    // The route loader already fetches fresh settings before editing.
    refetchOnMount: false,
    queryFn: ({ signal }) => get<UserPreferences>('preferences', signal)
  });

export interface ServerParams {
  domains: string[];
  defaultDomain: string;
}

export const serverParamsQuery = () =>
  queryOptions({
    queryKey: ['admin', 'server-params'],
    queryFn: ({ signal }) => get<ServerParams>('admin/server-params', signal)
  });

export const autoRunQuery = () =>
  queryOptions({
    queryKey: ['admin', 'auto-run'],
    queryFn: ({ signal }) => get<AutoRunView>('admin/auto-run', signal)
  });

export const jobRunnersQuery = () =>
  queryOptions({
    queryKey: ['admin', 'job-runners'],
    queryFn: ({ signal }) => get<JobRunners>('admin/job-runners', signal)
  });

export const globalPrivilegesQuery = () =>
  queryOptions({
    queryKey: ['admin', 'global-privileges'],
    queryFn: ({ signal }) =>
      get<GlobalPrivileges>('admin/global-privileges', signal)
  });

// The keys of admin lists start with the end point (e.g., `admin/groups`),
// so that invalidating it refreshes everything read from it

/** All the items of an admin list, for choosing from them */
const adminListQuery = <T>(endPoint: string) =>
  queryOptions({
    queryKey: [endPoint, 'all'],
    queryFn: async ({ signal }) =>
      (await get<SearchResponse<T>>(`${endPoint}?unlimited=1`, signal)).items
  });

export const assignableGroupsQuery = () =>
  queryOptions({
    queryKey: ['admin/groups', 'assignable'],
    queryFn: ({ signal }) =>
      get<AssignableGroup[]>('admin/assignable-groups', signal)
  });

export const allGroupsQuery = () => adminListQuery<Group>('admin/groups');
export const allProjectsQuery = () => adminListQuery<Project>('admin/projects');
export const autoRunRulesQuery = () =>
  adminListQuery<AutoRule>('admin/auto-run-rules');
export const allPluginsQuery = () => adminListQuery<Plugin>('admin/plugins');

export interface PageParams {
  page: number;
  limit: number;
}

/** A page of an admin list */
export const adminPageQuery = <T>(endPoint: string, params: PageParams) =>
  queryOptions({
    queryKey: [endPoint, 'page', params],
    queryFn: ({ signal }) =>
      get<SearchResponse<T>>(
        `${endPoint}?page=${params.page}&limit=${params.limit}`,
        signal
      )
  });

export const domainsQuery = () =>
  queryOptions({
    queryKey: ['admin', 'domains'],
    queryFn: ({ signal }) =>
      get<string[]>('admin/server-params/domains', signal)
  });
