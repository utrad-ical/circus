import React, { type MouseEvent, useEffect, useRef } from 'react';
import classnames from 'classnames';
import styles from './DataGrid.module.css';
import table from './table.module.css';

const normalizeColumn = <T extends {}>(
  c: string | DataGridColumnDefinition<T>
) => {
  const ret =
    typeof c === 'string'
      ? ({ key: c, caption: c } as DataGridColumnDefinition<T>)
      : { ...c };
  const key = ret.key as string;
  if (!('className' in ret)) ret.className = key ? kebabCase(key) : undefined;
  return ret as DataGridColumnDefinition<T>;
};

const kebabCase = (str: string) => {
  return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
};

export type DataGridRenderer<T> = React.FC<{
  value: T;
  index: number;
}>;

/**
 * Defined how to render a column of a DataGrid.
 * You have to set `key`, or `renderer`, or both.
 */
export interface DataGridColumnDefinition<T extends {} = any> {
  key?: string;
  caption?: string;
  className?: string;
  renderer?: DataGridRenderer<T>;
}

export interface DataGridProps<T extends {}> {
  value: T[];
  onItemClick?: (
    index: number,
    item: T,
    event: MouseEvent<HTMLTableRowElement>
  ) => void;
  active?: T;
  columns: DataGridColumnDefinition<T>[];
  itemPrimaryKey?: keyof T;
  itemSelectable?: boolean;
  selectedItems?: string[];
  onSelectionChange?: (id: string, isSelected: boolean) => void;
  className?: string;
}

const DataGrid: <T extends {}>(
  props: DataGridProps<T>
) => React.ReactElement<any, any> = props => {
  const {
    value,
    onItemClick,
    active,
    className,
    itemPrimaryKey,
    itemSelectable,
    selectedItems,
    onSelectionChange
  } = props;
  const columns = props.columns.map(normalizeColumn);
  if (itemSelectable && !itemPrimaryKey)
    throw new Error('itemPrimaryKey not set');

  const handleSelectAllChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const checked = ev.target.checked;
    value
      .map(item => item[itemPrimaryKey!] as any as string)
      .forEach(id => onSelectionChange?.(id, checked));
  };

  const allCheckStatus =
    !itemSelectable || !selectedItems
      ? undefined
      : (() => {
          const allIds = value.map(
            item => item[itemPrimaryKey!] as any as string
          );
          const selected = allIds.filter(id => selectedItems.indexOf(id) >= 0);
          if (selected.length === 0) return false;
          if (selected.length === allIds.length) return true;
          return 'indeterminate';
        })();

  const allCheckRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // `indeterminate` cannot be set via HTML attributes
    if (!allCheckRef.current) return;
    allCheckRef.current.indeterminate = allCheckStatus === 'indeterminate';
  }, [allCheckStatus]);

  return (
    <table
      className={classnames(
        'data-grid',
        table.table,
        table.hover,
        table.condensed,
        table.middle,
        styles.dataGrid,
        onItemClick && styles.clickable,
        className
      )}
    >
      <thead>
        <tr>
          {itemSelectable && (
            <th>
              <input
                aria-label="Select all on this page"
                ref={allCheckRef}
                type="checkbox"
                checked={allCheckStatus === true}
                onChange={handleSelectAllChange}
              />
            </th>
          )}
          {columns.map(c => (
            <th key={c.className} className={c.className}>
              {c.caption}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {value.map((item, i) => {
          const key = itemPrimaryKey
            ? (item[itemPrimaryKey] as any as string)
            : String(i);
          return (
            <tr
              key={key}
              className={classnames(active === item && table.active)}
              onClick={event => onItemClick?.(i, item, event)}
            >
              {itemSelectable && itemPrimaryKey && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select row ${i + 1}`}
                    checked={selectedItems!.indexOf(key) >= 0}
                    onChange={ev => {
                      ev.stopPropagation();
                      onSelectionChange!(key, ev.target.checked);
                    }}
                  />
                </td>
              )}
              {columns.map(c => {
                const Renderer = c.renderer;
                return (
                  <td key={c.className} className={c.className}>
                    {Renderer ? (
                      <Renderer value={item} index={i} />
                    ) : (
                      (item as any)[c.key!]
                    )}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

export default DataGrid;
