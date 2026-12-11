import type { FC } from 'react';
import React, { useEffect } from 'react';
import type {
  EnsureQueryDataOptions,
  QueryClient
} from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useLocation,
  useRouterState
} from '@tanstack/react-router';
import { DialogHost } from '#components/dialogs.tsx';
import LoadingBar from '#components/LoadingBar.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import AdminIndex from '#pages/admin/AdminIndex.tsx';
import GeneralAdmin from '#pages/admin/GeneralAdmin.tsx';
import GroupAdmin from '#pages/admin/GroupAdmin.tsx';
import PluginAdmin from '#pages/admin/PluginAdmin.tsx';
import PluginJobManagerAdmin from '#pages/admin/PluginJobManagerAdmin.tsx';
import PluginJobQueueAdmin from '#pages/admin/PluginJobQueueAdmin.tsx';
import ProjectAdmin from '#pages/admin/ProjectAdmin.tsx';
import UserAdmin from '#pages/admin/UserAdmin.tsx';
import Application from '#pages/Application.tsx';
import CaseDetail from '#pages/case-detail/CaseDetail.tsx';
import CreateNewCase from '#pages/CreateNewCase.tsx';
import CreateNewJob from '#pages/CreateNewJob.tsx';
import HomePage from '#pages/HomePage.tsx';
import ImportCase from '#pages/ImportCase.tsx';
import ImportSeries from '#pages/ImportSeries.tsx';
import LoginScreen from '#pages/LoginScreen.tsx';
import MyCaseList from '#pages/mylist/MyCaseList.tsx';
import MyPluginJobList from '#pages/mylist/MyPluginJobList.tsx';
import MySeriesList from '#pages/mylist/MySeriesList.tsx';
import NotFound from '#pages/NotFound.tsx';
import OneTimeLogin from '#pages/OneTimeLogin.tsx';
import PluginJobDetail from '#pages/plugin-job-detail/PluginJobDetail.tsx';
import RouteError, {
  NotLoggedInError,
  SessionUserChangedError
} from '#pages/RouteError.tsx';
import { hasSessionUserChanged } from '#utils/sessionUserCheck.ts';
import Preferences from '#pages/Preferences.tsx';
import CaseSearch from '#pages/search/CaseSearch.tsx';
import PluginJobQueueSearch from '#pages/search/PluginJobQueueSearch.tsx';
import PluginJobSearch from '#pages/search/PluginJobSearch.tsx';
import SeriesSearch from '#pages/search/SeriesSearch.tsx';
import SeriesDetail from '#pages/SeriesDetail.tsx';
import TokenManagement from '#pages/TokenManagement.tsx';
import { dismissMessagesOnPageChange } from '#utils/messages.ts';
import { queryClient } from './queryClient.ts';
import {
  lastSearch,
  type ListSearch,
  optionalString,
  searchQuery,
  validateListSearch
} from '#utils/searchList.ts';
import {
  listPages,
  type PresetSearchName,
  findPreset,
  readCondition,
  searchPages
} from '#utils/searchPresets.ts';
import { defaultLimit, isValidLimit } from '#components/ResultsView.tsx';
import {
  adminPageQuery,
  allGroupsQuery,
  allPluginsQuery,
  allProjectsQuery,
  caseQuery,
  domainsQuery,
  globalPrivilegesQuery,
  pluginJobManagerQuery,
  pluginJobQuery,
  pluginQuery,
  preferencesQuery,
  seriesQuery,
  serverParamsQuery,
  tokensQuery
} from './queries.ts';
import { appLoginManager } from './session.ts';
import { getLoginUser } from '#utils/useLoginUser.ts';

const Root: FC = () => {
  const pathname = useLocation({ select: location => location.pathname });
  useEffect(() => {
    // Hide message boxes which should not persist across page changes
    dismissMessagesOnPageChange();
  }, [pathname]);

  return (
    <>
      <LoadingBar />
      <Outlet />
      <DialogHost />
    </>
  );
};

interface RouterContext {
  queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Root,
  notFoundComponent: NotFound
});

type QueryToLoad = EnsureQueryDataOptions<any, Error, any, any>;

/**
 * A page in the app.
 * @param queries The data to load before showing the page.
 * @param fresh Always reads the data from the server, not from the cache.
 *   Needed when the page copies the data into a form.
 */
const page = <TPath extends string>(
  path: TPath,
  component: FC,
  queries: (() => QueryToLoad)[] = [],
  fresh = false
) =>
  createRoute({
    getParentRoute: () => appRoute,
    path,
    loader: ({ context: { queryClient } }) =>
      Promise.all(
        queries.map(q =>
          fresh ? queryClient.fetchQuery(q()) : queryClient.ensureQueryData(q())
        )
      ),
    component
  });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: LoginScreen
});

const oneTimeLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'otp',
  validateSearch: (
    search: Record<string, unknown>
  ): { pwd?: string; redirect?: string } => ({
    pwd: optionalString(search.pwd),
    redirect: optionalString(search.redirect)
  }),
  component: OneTimeLogin
});

/** The pages with the navigation bar, shown after logging in */
/**
 * Creates a new page for each path, as before; not for the search params.
 * Uses the path loaded, so the old page stays while the next one loads.
 * Before the first load, uses the path being loaded to avoid a remount.
 */
const AppLayout: FC = () => {
  const pathname = useRouterState({
    select: s => s.resolvedLocation?.pathname ?? s.location.pathname
  });
  return (
    <Application>
      <Outlet key={pathname} />
    </Application>
  );
};

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: async ({ preload }) => {
    if (hasSessionUserChanged()) throw new SessionUserChangedError();
    if (getLoginUser()) {
      // Check the login state without waiting, as before
      if (!preload) appLoginManager.refreshUserInfo(false);
      return;
    }
    await appLoginManager.refreshUserInfo(true);
    if (!getLoginUser()) throw new NotLoggedInError();
  },
  component: () => <AppLayout />,
  errorComponent: props => (
    <Application>
      <RouteError {...props} />
    </Application>
  )
});

const seriesDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'series/$uid',
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(seriesQuery(params.uid)),
  component: SeriesDetail
});

/** The page and the number of items per page of a list */
export interface PageSearch {
  page?: number;
  limit?: number;
}

const validatePageSearch = (search: Record<string, unknown>): PageSearch => {
  const page = Number(search.page);
  const limit = Number(search.limit);
  return {
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    limit: isValidLimit(limit) && limit !== defaultLimit ? limit : undefined
  };
};

/**
 * An admin page with a list (`EditorPage`).
 * @param endPoint The API end point of the list.
 */
const adminListPage = <TPath extends string>(
  path: TPath,
  component: FC,
  endPoint: string,
  queries: (() => QueryToLoad)[] = []
) =>
  createRoute({
    getParentRoute: () => appRoute,
    path,
    validateSearch: validatePageSearch,
    loaderDeps: ({ search }) => ({
      page: search.page ?? 1,
      limit: search.limit ?? defaultLimit
    }),
    loader: ({ context: { queryClient }, deps }) =>
      Promise.all([
        queryClient.ensureQueryData(adminPageQuery(endPoint, deps)),
        ...queries.map(q => queryClient.ensureQueryData(q()))
      ]),
    component
  });

const listView = (search: ListSearch, defaultSort: string) => ({
  sort: search.sort ?? defaultSort,
  page: search.page ?? 1,
  limit: search.limit ?? defaultLimit
});

/**
 * A search page with a condition bar.
 * Opened without a search, it shows the last one.
 */
const searchPage = <TPath extends string>(
  path: TPath,
  component: FC,
  searchName: PresetSearchName
) => {
  const { endPoint, fields, defaultSort } = searchPages[searchName];
  return createRoute({
    getParentRoute: () => appRoute,
    path,
    validateSearch: validateListSearch,
    beforeLoad: ({ search, params, location }) => {
      if ('presetName' in params) return;
      if (Object.values(search).some(v => v !== undefined)) return;
      const last = lastSearch(searchName);
      if (last && Object.values(last).some(v => v !== undefined))
        throw redirect({
          to: location.pathname,
          search: last,
          replace: true
        } as any);
    },
    loaderDeps: ({ search }) => search,
    loader: ({ context: { queryClient }, deps, params }) => {
      const preset =
        'presetName' in params
          ? findPreset(
              getLoginUser()?.preferences,
              searchName,
              params.presetName as string
            )
          : undefined;
      const { filter } = readCondition(deps.q ?? preset?.query ?? '', fields);
      if (!filter) return; // The page shows the error
      const search = { ...deps };
      search.sort ??= preset?.sort;
      search.limit ??= preset?.limit;
      // A failure is shown as a message, keeping the page
      return queryClient.prefetchQuery(
        searchQuery(endPoint, filter, listView(search, defaultSort))
      );
    },
    component
  });
};

/**
 * A page with a list, such as a my list.
 * @param endPointOf The end point, if it depends on the path.
 * @param queries The other data to load before showing the page.
 */
const listPage = <TPath extends string>(
  path: TPath,
  component: FC,
  listName: keyof typeof listPages,
  endPointOf: (
    endPoint: string,
    params: Record<string, string | undefined>
  ) => string | undefined = endPoint => endPoint,
  queries: (() => QueryToLoad)[] = []
) => {
  const { endPoint, defaultSort } = listPages[listName];
  return createRoute({
    getParentRoute: () => appRoute,
    path,
    validateSearch: validateListSearch,
    loaderDeps: ({ search }) => search,
    loader: ({ context: { queryClient }, deps, params }) => {
      const theEndPoint = endPointOf(endPoint, params as any);
      return Promise.all([
        theEndPoint &&
          queryClient.prefetchQuery(
            searchQuery(theEndPoint, {}, listView(deps, defaultSort))
          ),
        ...queries.map(q => queryClient.ensureQueryData(q()))
      ]);
    },
    component
  });
};

const myListEndPoint = (
  endPoint: string,
  params: Record<string, string | undefined>
) => (params.myListId ? `${endPoint}/${params.myListId}` : undefined);

const caseDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'case/$caseId',
  loader: async ({ context: { queryClient }, params }) => {
    // Always fresh, as the page edits the latest revision
    const caseData = await queryClient.fetchQuery(caseQuery(params.caseId));
    const projects = getLoginUser()?.accessibleProjects ?? [];
    if (!projects.some(p => p.projectId === caseData.projectId)) {
      throw new Error('You do not have access to this project.');
    }
    const latest = caseData.revisions[caseData.revisions.length - 1];
    const seriesUids = new Set(latest.series.map(s => s.seriesUid));
    await Promise.all(
      Array.from(seriesUids, uid =>
        queryClient.ensureQueryData(seriesQuery(uid))
      )
    );
  },
  component: CaseDetail
});

const pluginJobDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'plugin-job/$jobId',
  validateSearch: (
    search: Record<string, unknown>
  ): { initialmode?: string } => ({
    initialmode: optionalString(search.initialmode)
  }),
  loader: async ({ context: { queryClient }, params }) => {
    // Always fresh, as the page shows the feedback entered by others
    const job = await queryClient.fetchQuery(pluginJobQuery(params.jobId));
    const seriesUids = new Set(job.series.map(s => s.seriesUid));
    await Promise.all([
      queryClient.ensureQueryData(pluginQuery(job.pluginId)),
      ...Array.from(seriesUids, uid =>
        queryClient.ensureQueryData(seriesQuery(uid))
      )
    ]);
  },
  component: PluginJobDetail
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  oneTimeLoginRoute,
  appRoute.addChildren([
    page('home', HomePage),
    listPage('plugin-job-queue', PluginJobQueueSearch, 'pluginJobQueue'),
    page('import-series', ImportSeries),
    page('import-case', ImportCase),
    page('new-case/$seriesUid', CreateNewCase),
    page('new-job/$seriesUid', CreateNewJob),
    page('admin', AdminIndex),
    page('admin/general', GeneralAdmin, [serverParamsQuery], true),
    adminListPage('admin/group', GroupAdmin, 'admin/groups', [
      domainsQuery,
      globalPrivilegesQuery,
      allProjectsQuery,
      allPluginsQuery
    ]),
    adminListPage('admin/user', UserAdmin, 'admin/users', [allGroupsQuery]),
    adminListPage('admin/project', ProjectAdmin, 'admin/projects'),
    page('admin/plugin-job-manager', PluginJobManagerAdmin, [
      pluginJobManagerQuery
    ]),
    adminListPage('admin/plugins', PluginAdmin, 'admin/plugins'),
    listPage(
      'admin/plugin-job-queue',
      PluginJobQueueAdmin,
      'globalJobQueue',
      undefined,
      [allPluginsQuery]
    ),
    searchPage('browse/series', SeriesSearch, 'series'),
    searchPage('browse/series/preset/$presetName', SeriesSearch, 'series'),
    listPage(
      'browse/series/mylist/{-$myListId}',
      MySeriesList,
      'mySeriesList',
      myListEndPoint
    ),
    searchPage('browse/case', CaseSearch, 'case'),
    searchPage('browse/case/preset/$presetName', CaseSearch, 'case'),
    listPage(
      'browse/case/mylist/{-$myListId}',
      MyCaseList,
      'myCaseList',
      myListEndPoint
    ),
    searchPage('browse/plugin-jobs', PluginJobSearch, 'pluginJob'),
    searchPage(
      'browse/plugin-jobs/preset/$presetName',
      PluginJobSearch,
      'pluginJob'
    ),
    listPage(
      'browse/plugin-jobs/mylist/{-$myListId}',
      MyPluginJobList,
      'myPluginJobList',
      myListEndPoint
    ),
    seriesDetailRoute,
    caseDetailRoute,
    pluginJobDetailRoute,
    page('preference', Preferences, [preferencesQuery], true),
    page('tokens', TokenManagement, [tokensQuery])
  ])
]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  // Let TanStack Query decide whether to reload the data
  defaultPreloadStaleTime: 0,
  defaultPreload: 'intent',
  defaultPendingComponent: () => <LoadingIndicator />,
  defaultPendingMinMs: 300,
  defaultErrorComponent: RouteError,
  // Plain strings as in URLSearchParams, not JSON (`?pwd=123` stays a string)
  parseSearch: search => Object.fromEntries(new URLSearchParams(search)),
  stringifySearch: search => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const str = params.toString();
    return str ? `?${str}` : '';
  }
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
