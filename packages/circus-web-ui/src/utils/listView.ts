export const limitOptions = [10, 20, 50, 100, 200].map(String);
export const defaultLimit = 20;

export interface PageSearch {
  page?: number;
  limit?: number;
}

/** URL parameters omit the defaults. */
export interface ListSearch extends PageSearch {
  q?: string;
  sort?: string;
}

export interface ListView {
  sort: string;
  page: number;
  limit: number;
}

export const optionalString = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

export const validatePageSearch = (
  search: Record<string, unknown>
): PageSearch => {
  const page = Number(search.page);
  const limit = Number(search.limit);
  return {
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    limit:
      limitOptions.includes(String(limit)) && limit !== defaultLimit
        ? limit
        : undefined
  };
};

export const validateListSearch = (
  search: Record<string, unknown>
): ListSearch => {
  const sort = optionalString(search.sort);
  return {
    q: optionalString(search.q),
    sort: sort && /^-?[\w.]+$/.test(sort) ? sort : undefined,
    ...validatePageSearch(search)
  };
};

export const listView = (
  search: ListSearch,
  defaultSort: string
): ListView => ({
  sort: search.sort ?? defaultSort,
  page: search.page ?? 1,
  limit: search.limit ?? defaultLimit
});
