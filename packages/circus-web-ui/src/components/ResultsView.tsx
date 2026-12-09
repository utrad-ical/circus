import type { ReactNode, ComponentType } from 'react';
import React, { Fragment } from 'react';
import Select from '#components/Select.tsx';
import Pagination from '#components/Pagination.tsx';
import AutoReloadSwitch from './AutoReloadSwitch.tsx';
import Icon from '#components/Icon.tsx';
import classnames from 'classnames';
import styles from './SearchResultsView.module.css';

const limitOptions = [10, 20, 50, 100, 200].map(String);

export const defaultLimit = 20;

/** Whether the value is one of the items-per-page choices */
export const isValidLimit = (limit: number) =>
  limitOptions.includes(String(limit));

const ItemsPerPageOptionRenderer: React.FC<{ caption: number }> = props => (
  <Fragment>{props.caption} items</Fragment>
);

const noSelection: string[] = [];

export type ResultsDataView<Item> = ComponentType<{
  value: Item[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
  active?: Item;
}>;

/**
 * Displays a page of results along with pager and sort changer.
 * Where the results come from is up to the caller.
 */
const ResultsView = <Item,>(props: {
  items: Item[];
  totalItems: number;
  page: number;
  limit: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  sort?: string;
  sortOptions?: Record<string, string>;
  onSortChange?: (sort: string) => void;
  onRefresh?: () => void;
  busy?: boolean;
  dataView: ResultsDataView<Item>;
  selected?: string[];
  onSelectionChange?: (id: string, isSelected: boolean) => void;
  active?: Item;
  children?: ReactNode;
}) => {
  const {
    items,
    totalItems,
    page,
    limit,
    onPageChange,
    onLimitChange,
    sort,
    sortOptions,
    onSortChange,
    onRefresh,
    busy,
    dataView: DataView,
    selected = noSelection,
    onSelectionChange = () => {},
    active,
    children
  } = props;

  const handleSortChange = (newSort: string) => {
    if (newSort !== sort) onSortChange?.(newSort);
  };

  const handlePageClick = (newPage: number) => {
    if (newPage !== page) onPageChange(newPage);
  };

  const handleLimitChange = (newLimit: number) => {
    if (newLimit !== limit) onLimitChange(newLimit);
  };

  const pages = Math.ceil(totalItems / limit);
  const showPagenation = pages >= 2 || page >= 2;
  return (
    <div
      className={classnames(styles.searchResultsView, {
        [styles.busy]: busy
      })}
    >
      <div className={styles.header}>
        <div>{children}</div>
        <div>
          {totalItems + ' Result' + (totalItems !== 1 ? 's' : '')}
          &emsp;
          <Select
            size="small"
            options={limitOptions}
            value={limit}
            onChange={handleLimitChange}
            disabled={busy}
            renderer={ItemsPerPageOptionRenderer}
            numericalValue
          />
          {onRefresh && (
            <Fragment>
              &emsp;
              <AutoReloadSwitch
                size="small"
                onRefresh={onRefresh}
                disabled={busy}
              />
            </Fragment>
          )}
          {sortOptions && (
            <Fragment>
              &emsp;
              <Icon icon="material-swap_vert" />
              &ensp;
              <Select
                size="small"
                options={sortOptions}
                value={sort ?? ''}
                onChange={handleSortChange}
                disabled={busy}
              />
            </Fragment>
          )}
        </div>
      </div>
      {showPagenation && (
        <div className={styles.pager}>
          <Pagination
            pages={pages}
            activePage={page}
            onSelect={handlePageClick}
          />
        </div>
      )}
      <DataView
        value={items}
        selected={selected}
        onSelectionChange={onSelectionChange}
        active={active}
      />
      {showPagenation && (
        <div className={styles.pager}>
          <Pagination
            pages={pages}
            activePage={page}
            onSelect={handlePageClick}
          />
        </div>
      )}
    </div>
  );
};

export default ResultsView;
