import type { SearchResponse } from '@utrad-ical/circus-api-schema';
import {
  keepPreviousData,
  queryOptions,
  useQuery,
  useQueryClient
} from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { atom, getDefaultStore, useAtom } from 'jotai';
import { useEffect, useMemo, useState } from 'react';
import { defaultLimit, isValidLimit } from '#components/ResultsView.tsx';
import { api } from '#utils/api.ts';
import { type PresetSearchName, searchPages } from '#utils/searchPresets.ts';

/**
 * How a list is shown: the sort order (e.g., `-createdAt` for descending),
 * the page and the number of items per page.
 */
export interface ListView {
  sort: string;
  page: number;
  limit: number;
}

/** A list shown in the URL; the defaults are left out */
export interface ListSearch {
  q?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export const optionalString = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

export const validateListSearch = (
  search: Record<string, unknown>
): ListSearch => {
  const sort = optionalString(search.sort);
  const page = Number(search.page);
  const limit = Number(search.limit);
  return {
    q: optionalString(search.q),
    sort: sort && /^-?[\w.]+$/.test(sort) ? sort : undefined,
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    limit: isValidLimit(limit) && limit !== defaultLimit ? limit : undefined
  };
};

/** `-createdAt` → `{"createdAt":-1}` */
const sortToJson = (sort: string) =>
  JSON.stringify({ [sort.replace(/^-/, '')]: sort.startsWith('-') ? -1 : 1 });

/**
 * A page of the search results.
 * The key starts with the end point, as those of admin lists.
 */
export const searchQuery = <T>(
  endPoint: string,
  filter: object,
  view: ListView
) =>
  queryOptions({
    queryKey: [endPoint, 'search', filter, view],
    // Not loaded again just after the route loaded it, as suspense queries
    staleTime: 1000,
    // Without the abort signal, a page shown again while loading (as in Strict
    // Mode) shares the request, instead of cancelling and sending it again
    queryFn: () =>
      api<SearchResponse<T>>(endPoint, {
        params: {
          filter: JSON.stringify(filter),
          sort: sortToJson(view.sort),
          page: view.page,
          limit: view.limit
        }
      })
  });

/** Refreshes the lists read from the end points that start with `prefix` */
export const invalidateLists = (
  queryClient: ReturnType<typeof useQueryClient>,
  prefix: string
) =>
  queryClient.invalidateQueries({
    predicate: query => {
      const [endPoint] = query.queryKey;
      return typeof endPoint === 'string' && endPoint.startsWith(prefix);
    }
  });

/** A selected item, kept so that it can be read on another page */
interface Selected {
  id: string;
  item: unknown;
}

/** The selected items of each list, in the order of selection */
export const selectionsAtom = atom<Record<string, Selected[]>>({});

/** The items to go through with the "next" and "previous" buttons */
export const nextPreviousListAtom = atom<string[]>([]);

/** The last search of each search page, opened again without a search */
export const lastSearchesAtom = atom<Record<string, ListSearch>>({});

/** The preset each search page last left; saved over by default */
export const presetOriginsAtom = atom<Record<string, string | undefined>>({});

/** Remembers the preset the search leaves (or none) */
export const setPresetOrigin = (searchName: string, presetName?: string) =>
  getDefaultStore().set(presetOriginsAtom, prev => ({
    ...prev,
    [searchName]: presetName
  }));

/** Discards the state of the lists, as on logging out */
export const resetListState = () => {
  const store = getDefaultStore();
  store.set(selectionsAtom, {});
  store.set(nextPreviousListAtom, []);
  store.set(lastSearchesAtom, {});
  store.set(presetOriginsAtom, {});
};

export const rememberSearch = (searchName: string, search: ListSearch) => {
  const store = getDefaultStore();
  store.set(lastSearchesAtom, prev => ({ ...prev, [searchName]: search }));
};

export const lastSearch = (searchName: string): ListSearch | undefined =>
  getDefaultStore().get(lastSearchesAtom)[searchName];

const noSelection: Selected[] = [];

export const useSelection = <T = unknown>(listName: string) => {
  const [selections, setSelections] = useAtom(selectionsAtom);
  const entries = selections[listName] ?? noSelection;
  const selected = useMemo(() => entries.map(e => e.id), [entries]);
  const selectedItems = useMemo(() => entries.map(e => e.item as T), [entries]);
  const update = (change: (entries: Selected[]) => Selected[]) =>
    setSelections(prev => ({
      ...prev,
      [listName]: change(prev[listName] ?? [])
    }));
  return {
    selected,
    selectedItems,
    select: (id: string, item: T) =>
      update(entries =>
        entries.some(e => e.id === id) ? entries : [...entries, { id, item }]
      ),
    deselect: (removed: string[]) =>
      update(entries => entries.filter(e => !removed.includes(e.id))),
    /** Takes the new contents of the items loaded again */
    refreshItems: (items: Map<string, T>) =>
      update(entries =>
        entries.some(e => items.has(e.id) && items.get(e.id) !== e.item)
          ? entries.map(e =>
              items.has(e.id) ? { id: e.id, item: items.get(e.id) } : e
            )
          : entries
      ),
    /** Changes the selected items, as after editing them */
    changeItems: (change: (item: T, id: string) => T) =>
      update(entries =>
        entries.map(e => ({ id: e.id, item: change(e.item as T, e.id) }))
      ),
    clear: () => update(entries => (entries.length ? [] : entries))
  };
};

/** What a results view needs */
export interface ListState<T> {
  listName: string;
  endPoint: string;
  data: SearchResponse<T> | undefined;
  isFetching: boolean;
  view: ListView;
  changeView: (view: Partial<ListView>) => void;
  refresh: () => void;
}

/**
 * A list whose view is in the URL (`sort`, `page`, `limit`).
 * @param filter `undefined` searches nothing (e.g., an invalid condition).
 * @param searchName The name to remember the last search, for search pages.
 * @param preset The preset of the page, whose view is the default there.
 *   Another sort order or page size leaves the preset.
 */
export const useUrlList = <T>(options: {
  listName: string;
  endPoint: string;
  filter: object | undefined;
  defaultSort: string;
  refetchInterval?: number;
  searchName?: PresetSearchName;
  preset?: { query: string; sort?: string; limit?: number };
}): ListState<T> => {
  const { listName, endPoint, filter, searchName, preset } = options;
  const search = useSearch({ strict: false }) as ListSearch;
  const { presetName } = useParams({ strict: false });
  const navigate = useNavigate();
  const defaultSort = preset?.sort ?? options.defaultSort;
  const defaultLimitHere = preset?.limit ?? defaultLimit;
  const view: ListView = {
    sort: search.sort ?? defaultSort,
    page: search.page ?? 1,
    limit: search.limit ?? defaultLimitHere
  };
  const list = useListQuery<T>(
    listName,
    endPoint,
    filter,
    view,
    options.refetchInterval
  );

  const changeView = (change: Partial<ListView>) => {
    const next = { ...view, ...change };
    // Another order or size starts from the first page
    if (!('page' in change)) next.page = 1;
    // A preset is on a search page
    if (presetName && searchName && !('page' in change)) {
      const newSearch: ListSearch = {
        q: (search.q ?? preset?.query) || undefined,
        sort: next.sort !== options.defaultSort ? next.sort : undefined,
        limit: next.limit !== defaultLimit ? next.limit : undefined
      };
      rememberSearch(searchName, newSearch);
      setPresetOrigin(searchName, preset ? presetName : undefined);
      navigate({ to: searchPages[searchName].path, search: newSearch });
      return;
    }
    const newSearch: ListSearch = {
      q: search.q,
      sort: next.sort !== defaultSort ? next.sort : undefined,
      page: next.page > 1 ? next.page : undefined,
      limit: next.limit !== defaultLimitHere ? next.limit : undefined
    };
    // Before leaving the page empty, which would bring back the last search
    // (a preset page remembers its condition by itself)
    if (searchName && !presetName)
      rememberSearch(searchName, { ...newSearch, page: undefined });
    navigate({ to: '.', search: prev => ({ ...prev, ...newSearch }) });
  };

  return { ...list, view, changeView };
};

/** A list whose view is kept in the component, such as one in a page */
export const useLocalList = <T>(options: {
  listName: string;
  endPoint: string;
  filter: object | undefined;
  defaultSort: string;
}): ListState<T> => {
  const { listName, endPoint, filter, defaultSort } = options;
  const searchKey = JSON.stringify([endPoint, filter]);
  const [state, setState] = useState(() => ({
    searchKey,
    view: { sort: defaultSort, page: 1, limit: defaultLimit }
  }));
  // Another search starts from the first page
  const view =
    state.searchKey === searchKey ? state.view : { ...state.view, page: 1 };
  const list = useListQuery<T>(listName, endPoint, filter, view);
  const changeView = (change: Partial<ListView>) =>
    setState({
      searchKey,
      view: { ...view, ...change, page: change.page ?? 1 }
    });
  return { ...list, view, changeView };
};

const useListQuery = <T>(
  listName: string,
  endPoint: string,
  filter: object | undefined,
  view: ListView,
  refetchInterval?: number
) => {
  const query = useQuery({
    refetchInterval,
    ...searchQuery<T>(endPoint, filter ?? {}, view),
    enabled: filter !== undefined,
    // Shows the previous page while the next one is loaded
    placeholderData: keepPreviousData
  });

  // Another search starts without selected items
  const { clear } = useSelection(listName);
  const searchKey = JSON.stringify([endPoint, filter]);
  useEffect(() => {
    clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  return {
    listName,
    endPoint,
    data: filter !== undefined ? query.data : undefined,
    isFetching: query.isFetching,
    refresh: () => query.refetch()
  };
};
