import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Whether cached data may have patient info, which the API includes
 * according to the `personalInfoView` preference:
 * a series (`['series', uid]`) and a search or list (`[endPoint, 'search', …]`).
 */
export const mayHavePatientInfo = (queryKey: QueryKey) =>
  queryKey[0] === 'series' || queryKey[1] === 'search';

/** Discards the cached data read with the previous `personalInfoView` */
export const discardPatientInfo = async (queryClient: QueryClient) => {
  const filters = {
    predicate: (q: { queryKey: QueryKey }) => mayHavePatientInfo(q.queryKey)
  };
  await queryClient.cancelQueries(filters);
  queryClient.removeQueries(filters);
};
