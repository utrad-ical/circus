import React, { type CSSProperties, type FC, type ReactNode } from 'react';
import classnames from 'classnames';
import styles from './DataGrid.module.css';

export type DataGridRenderer<T> = FC<{
  value: T;
  index: number;
}>;

export type RowLinkProps<T> = {
  value: T;
  className: string;
  children: ReactNode;
};

export interface DataGridColumnDefinition<T extends {} = any> {
  key?: string;
  caption?: string;
  className?: string;
  renderer?: DataGridRenderer<T>;
  /** A CSS grid track. The default sizes the column to its contents. */
  width?: string;
}

export interface DataGridProps<T extends {}> {
  value: T[];
  label?: string;
  onItemClick?: (index: number, item: T) => void;
  rowLink?: FC<RowLinkProps<T>>;
  /** Keep interactive controls outside the row link or edit button. */
  actions?: DataGridRenderer<T>;
  active?: T;
  isRowMuted?: (item: T) => boolean;
  columns: DataGridColumnDefinition<T>[];
  itemPrimaryKey?: keyof T;
  itemSelectable?: boolean;
  selectedItems?: string[];
  onSelectionChange?: (id: string, isSelected: boolean) => void;
  className?: string;
}

const DataGrid = <T extends {}>(props: DataGridProps<T>) => {
  const {
    value,
    label,
    columns,
    onItemClick,
    rowLink: RowLink,
    actions: Actions,
    active,
    isRowMuted,
    className,
    itemPrimaryKey,
    itemSelectable,
    selectedItems,
    onSelectionChange
  } = props;
  if (itemSelectable && !itemPrimaryKey)
    throw new Error('itemPrimaryKey not set');

  const ids = value.map((item, i) =>
    itemPrimaryKey ? String(item[itemPrimaryKey]) : String(i)
  );
  const selected = new Set(selectedItems);
  const count = ids.filter(id => selected.has(id)).length;
  const Cell = onItemClick ? 'span' : 'div';
  const tracks = [
    ...(itemSelectable ? ['32px'] : []),
    ...columns.map(c => c.width ?? 'auto'),
    ...(Actions ? ['max-content'] : [])
  ];
  const style = { '--grid-columns': tracks.join(' ') } as CSSProperties;

  return (
    <div className={styles.container}>
      <div
        className={classnames('data-grid', styles.dataGrid, className, {
          [styles.selectable]: itemSelectable,
          [styles.withActions]: Actions,
          [styles.linked]: RowLink
        })}
        style={style}
      >
        <div className={styles.header}>
          {itemSelectable && (
            <label className={styles.check}>
              <input
                type="checkbox"
                aria-label="Select all on this page"
                ref={el => {
                  if (el) el.indeterminate = count > 0 && count < ids.length;
                }}
                checked={count > 0 && count === ids.length}
                disabled={!ids.length}
                onChange={event => {
                  const checked = event.target.checked;
                  for (const id of ids)
                    if (selected.has(id) !== checked)
                      onSelectionChange?.(id, checked);
                }}
              />
              <span>Select all</span>
            </label>
          )}
          {columns.map((c, i) => (
            <span key={i} className={c.className} aria-hidden="true">
              {c.caption}
            </span>
          ))}
        </div>
        <ul aria-label={label} className={styles.list}>
          {value.map((item, index) => {
            const id = ids[index];
            const cells = columns.map(
              ({ renderer: Renderer, key, className, caption }, i) => (
                <Cell key={i} className={classnames(styles.cell, className)}>
                  {caption && (
                    <span className={styles.caption}>{caption}: </span>
                  )}
                  {Renderer ? (
                    <Renderer value={item} index={index} />
                  ) : (
                    (item[key as keyof T] as ReactNode)
                  )}
                </Cell>
              )
            );
            return (
              <li
                key={id}
                className={classnames(
                  styles.row,
                  isRowMuted?.(item) && styles.muted,
                  active === item && styles.active
                )}
              >
                {itemSelectable && (
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      aria-label={`Select row ${index + 1}`}
                      checked={selected.has(id)}
                      onChange={ev =>
                        onSelectionChange?.(id, ev.target.checked)
                      }
                    />
                  </label>
                )}
                {RowLink ? (
                  <RowLink value={item} className={styles.body}>
                    {cells}
                  </RowLink>
                ) : onItemClick ? (
                  <button
                    type="button"
                    className={styles.body}
                    onClick={() => onItemClick(index, item)}
                  >
                    {cells}
                  </button>
                ) : (
                  <div className={styles.body}>{cells}</div>
                )}
                {Actions && (
                  <div className={styles.actions}>
                    <Actions value={item} index={index} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
export default DataGrid;
