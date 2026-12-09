import type { ReactNode } from 'react';
import type { SearchItem } from '#store/searches.ts';
import React from 'react';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { useAppDispatch, useAppSelector } from '#store/index.ts';
import * as searches from '#store/searches.ts';
import type { ResultsDataView } from './ResultsView.tsx';
import ResultsView from './ResultsView.tsx';

export const patientInfoSearchOptions: { readonly [key: string]: string } = {
  'patientInfo.patientName': 'patient name',
  'patientInfo.patientId': 'patient ID',
  'patientInfo.age': 'patient age'
};

export const makeSortOptions = (sortKeys: { [key: string]: string }) => {
  const options: { [key: string]: string } = {};
  Object.keys(sortKeys).forEach(k => {
    options[`{"${k}":-1}`] = `${sortKeys[k]} desc`;
    options[`{"${k}":1}`] = `${sortKeys[k]} asc`;
  });
  return options;
};

/**
 * Displays the results of a search kept in the Redux store.
 */
const SearchResultsView = <Item extends SearchItem>(props: {
  name: string;
  sortOptions?: Record<string, string>;
  dataView: ResultsDataView<Item>;
  active?: Item;
  refreshable?: boolean;
  children?: ReactNode;
}) => {
  const {
    name,
    sortOptions,
    dataView: DataView,
    active,
    refreshable,
    children
  } = props;
  const dispatch = useAppDispatch();
  const search = useAppSelector(state => state.searches.searches[name]);
  const dic = useAppSelector(state => {
    if (!search) return undefined;
    const resourceType =
      search.params.resource.resourceType ?? search.params.resource.endPoint;
    return state.searches.items[resourceType];
  });

  if (!search) return null;

  const {
    isFetching,
    params: { limit, page, sort },
    results
  } = search;

  if (isFetching && !dic) return <LoadingIndicator delay={1000} />;

  if (!dic || !results) return null; // Should not happen

  const { indexes, totalItems } = results;
  // Each data view is paired with its resource by the calling page.
  const items = indexes.map(index => dic[index]) as Item[];

  const handleRefresh = () => {
    if (isFetching) return;
    dispatch(searches.updateSearch(name, {}));
  };

  return (
    <ResultsView
      items={items}
      totalItems={totalItems}
      page={page}
      limit={limit}
      onPageChange={page => dispatch(searches.updateSearch(name, { page }))}
      onLimitChange={limit => dispatch(searches.updateSearch(name, { limit }))}
      sort={sort}
      sortOptions={sortOptions}
      onSortChange={sort => dispatch(searches.updateSearch(name, { sort }))}
      onRefresh={refreshable ? handleRefresh : undefined}
      busy={isFetching}
      dataView={DataView}
      selected={search.selected}
      onSelectionChange={(id, isSelected) =>
        dispatch(
          searches.selectionStatusChanged({ searchName: name, id, isSelected })
        )
      }
      active={active}
    >
      {children}
    </ResultsView>
  );
};

export default SearchResultsView;
