import type { ReactNode } from 'react';
import React, { createContext, useEffect, useMemo } from 'react';
import DataGrid, { type DataGridProps } from './DataGrid.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { type ListState, useSelection } from '#utils/searchList.ts';
import type { ResultsDataView } from './ResultsView.tsx';
import ResultsView from './ResultsView.tsx';

/** The IDs of the items shown, for the "next" and "previous" buttons */
export const ResultIdsContext = createContext<string[]>([]);

/** Define once per result type so the grid keeps its identity on re-render. */
export const createResultGrid = <Item extends object>(
  primaryKey: keyof Item & string,
  grid: Pick<
    DataGridProps<Item>,
    'columns' | 'label' | 'actions' | 'rowLink' | 'className'
  >
) => {
  const DataView: ResultsDataView<Item> = props => {
    const { value, selected, onSelectionChange, active } = props;
    return (
      <DataGrid
        {...grid}
        itemPrimaryKey={primaryKey}
        value={value}
        active={active}
        itemSelectable
        selectedItems={selected}
        onSelectionChange={onSelectionChange}
      />
    );
  };
  return { primaryKey, dataView: DataView };
};

/**
 * Displays a page of a list.
 */
const SearchResultsView = <Item,>(props: {
  list: ListState<Item>;
  primaryKey: keyof Item & string;
  sortOptions?: Record<string, string>;
  dataView: ResultsDataView<Item>;
  active?: Item;
  refreshable?: boolean;
  children?: ReactNode;
}) => {
  const {
    list,
    primaryKey,
    sortOptions,
    dataView: DataView,
    active,
    refreshable,
    children
  } = props;
  const { data, isFetching, view, changeView } = list;
  const { selected, select, deselect, refreshItems } = useSelection<Item>(
    list.listName
  );
  const itemsById = useMemo(
    () => new Map(data?.items.map(item => [String(item[primaryKey]), item])),
    [data, primaryKey]
  );

  // The selected items shown again may have changed (e.g., their tags)
  useEffect(() => {
    refreshItems(itemsById);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsById]);

  if (!data) return isFetching ? <LoadingIndicator delay={1000} /> : null;

  const ids = [...itemsById.keys()];
  const handleSelectionChange = (id: string, isSelected: boolean) =>
    isSelected ? select(id, itemsById.get(id)!) : deselect([id]);

  return (
    <ResultIdsContext.Provider value={ids}>
      <ResultsView
        items={data.items}
        totalItems={data.totalItems}
        page={view.page}
        limit={view.limit}
        onPageChange={page => changeView({ page })}
        onLimitChange={limit => changeView({ limit })}
        sort={view.sort}
        sortOptions={sortOptions}
        onSortChange={sort => changeView({ sort })}
        onRefresh={refreshable ? list.refresh : undefined}
        busy={isFetching}
        dataView={DataView}
        selected={selected}
        onSelectionChange={handleSelectionChange}
        active={active}
      >
        {children}
      </ResultsView>
    </ResultIdsContext.Provider>
  );
};

export default SearchResultsView;
