// The data read through TanStack Query, shared by the loaders and the pages.
// Errors are shown by the pages or the router, not by `api()`.
import { queryOptions } from '@tanstack/react-query';
import type {
  CaseDetail,
  Plugin,
  PluginJob,
  Series,
  UserPublic
} from '@utrad-ical/circus-api-schema';
import { api } from '#utils/api.ts';

const get = <T>(path: string, signal: AbortSignal) =>
  api<T>(path, { handleErrors: true }, signal);

export const seriesQuery = (seriesUid: string) =>
  queryOptions({
    queryKey: ['series', seriesUid],
    queryFn: ({ signal }) => get<Series>(`series/${seriesUid}`, signal)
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
