import React, { useState, useRef, useLayoutEffect } from 'react';
import classnames from 'classnames';
import {
  type LayoutAction,
  type LayoutInfo,
  layoutReducer
} from './gridLayout.ts';
import styles from './GridContainer.module.css';

export const defaultDragDataMimeType = 'text/grid-container-drop';

interface Props<T extends { key: string }> {
  /**
   * Entire list of the items that can be rendered.
   * Each item must be an object that at least has a `key` property.
   * You must also set the `layout` prop accordingly.
   * An item whose position is not specified in `layout` will NOT be displayed.
   */
  items: T[];
  /**
   * The layout object. Use this to change the number of columns/rows,
   * or change the visibility and position of each item.
   */
  layout: LayoutInfo;
  /**
   * Component to render the draggable header.
   * One of the items in `items` will be passed to this component.
   */
  renderHeader: React.ComponentType<{ value: T }>;
  /**
   * Component to render the content.
   * One of the items in `items` will be passed to this component.
   * This will automatically fit to the grid size.
   * Consider memoizing this component using `React.memo`, etc.
   */
  renderItem: React.ComponentType<{ value: T }>;
  /**
   * Triggered when a layout change happens on mouse drag.
   */
  onLayoutChange: (layout: LayoutInfo) => void;
  /**
   * The width of the gutter (px).
   */
  gutterWidth?: number;
  /**
   * The mime type of the drag data to respond.
   * Drag data of this type can be dropped from outside this component.
   * The drag data must contain a string key.
   */
  dragDataMimeType?: string;
  /**
   * If true, enables dragging out of the container to remove the item.
   */
  dragRemovable?: boolean;
  className?: string;
}

type DropDestination =
  | { type: 'cell'; position: number }
  | { type: 'column'; colLineIndex: number; row: number }
  | { type: 'row'; rowLineIndex: number; column: number }
  | { type: 'remove' };

/**
 * Grid-based container.
 */
const GridContainer = <T extends { key: string }>(
  props: Props<T>
): React.ReactElement => {
  const {
    items,
    layout,
    renderHeader: RenderHeading,
    renderItem: RenderItem,
    onLayoutChange,
    gutterWidth = 30,
    dragDataMimeType = defaultDragDataMimeType,
    dragRemovable = false,
    className
  } = props;

  const [dropDestination, setDropDestination] =
    useState<DropDestination | null>(null);
  const [fromKey, setFromKey] = useState<string | null>(null);
  const [gridLineStyle, setGridLineStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);

  const handleDragStart = (
    key: string,
    ev: React.DragEvent<HTMLDivElement>
  ) => {
    ev.dataTransfer.setData(dragDataMimeType, key);
    ev.dataTransfer.dropEffect = 'move';
    setFromKey(key);
  };

  const gridPositionToCss = (position: number) => {
    return {
      gridColumn: `${(position % layout.columns) + 1}/span 1`,
      gridRow: `${Math.floor(position / layout.columns) + 1}/span 1`
    };
  };

  const gridLineToCss = (
    dropIndicator: DropDestination,
    rect: DOMRect,
    layout: LayoutInfo,
    gutterWidth: number
  ) => {
    const cellWidth = rect.width / layout.columns;
    const cellHeight = rect.height / layout.rows;
    if (dropIndicator.type === 'column') {
      return {
        display: 'block',
        left: `${cellWidth * (dropIndicator.colLineIndex - 1) - gutterWidth / 2}px`,
        width: `${gutterWidth}px`,
        top: 0,
        bottom: 0
      };
    } else if (dropIndicator.type === 'row') {
      return {
        display: 'block',
        top: `${cellHeight * (dropIndicator.rowLineIndex - 1) - gutterWidth / 2}px`,
        height: `${gutterWidth}px`,
        left: 0,
        right: 0
      };
    } else throw new Error('Invalid drop indicator value');
  };

  useLayoutEffect(() => {
    if (
      containerRef.current &&
      dropDestination &&
      (dropDestination.type === 'column' || dropDestination.type === 'row')
    ) {
      const rect = containerRef.current.getBoundingClientRect();
      setGridLineStyle(
        gridLineToCss(dropDestination, rect, layout, gutterWidth)
      );
    } else {
      setGridLineStyle({});
    }
  }, [dropDestination, layout, gutterWidth]);

  const mousePosToGridPos = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect();
    const x = Math.floor((clientX - rect.x) / (rect.width / layout.columns));
    const y = Math.floor((clientY - rect.y) / (rect.height / layout.rows));
    return x + y * layout.columns;
  };

  const handleDragOver = (ev: React.DragEvent<HTMLDivElement>) => {
    if (!ev.dataTransfer.types.includes(dragDataMimeType)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';

    const rect = containerRef.current!.getBoundingClientRect();
    const cellWidth = rect.width / layout.columns;
    const cellHeight = rect.height / layout.rows;
    for (let col = 1; col <= layout.columns + 1; col++) {
      if (cellWidth < 30) break;
      if (
        Math.abs(ev.clientX - rect.x - (col - 1) * cellWidth) <
        gutterWidth / 2
      ) {
        const row = Math.floor((ev.clientY - rect.y) / cellHeight); // 0-based
        if (
          !dropDestination ||
          dropDestination.type !== 'column' ||
          dropDestination.colLineIndex !== col ||
          dropDestination.row !== row
        ) {
          setDropDestination({ type: 'column', colLineIndex: col, row });
        }
        return;
      }
    }
    for (let row = 1; row <= layout.rows + 1; row++) {
      if (cellHeight < 30) break;
      if (
        Math.abs(ev.clientY - rect.y - (row - 1) * cellHeight) <
        gutterWidth / 2
      ) {
        const column = Math.floor((ev.clientX - rect.x) / cellWidth); // 0-based
        if (
          !dropDestination ||
          dropDestination.type !== 'row' ||
          dropDestination.rowLineIndex !== row ||
          dropDestination.column !== column
        ) {
          setDropDestination({ type: 'row', rowLineIndex: row, column });
        }
        return;
      }
    }
    const position = mousePosToGridPos(ev.clientX, ev.clientY);
    if (
      !dropDestination ||
      dropDestination.type !== 'cell' ||
      dropDestination.position !== position
    ) {
      setDropDestination({ type: 'cell', position });
    }
  };

  const handleDrop = (ev: React.DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    if (!dropDestination) return;
    const fromKey = ev.dataTransfer.getData(dragDataMimeType);
    switch (dropDestination.type) {
      case 'cell': {
        const toIndex = mousePosToGridPos(ev.clientX, ev.clientY);
        const actions: LayoutAction[] = [
          { type: 'moveItem', payload: { fromKey, toIndex } },
          { type: 'pruneEmptyTracks' }
        ];
        onLayoutChange(actions.reduce(layoutReducer, layout));
        break;
      }
      case 'column': {
        const actions: LayoutAction[] = [
          {
            type: 'insertColumn',
            payload: { index: dropDestination.colLineIndex }
          },
          {
            type: 'moveItem',
            payload: {
              fromKey,
              toIndex:
                dropDestination.colLineIndex -
                1 +
                (layout.columns + 1) * dropDestination.row
            }
          },
          { type: 'pruneEmptyTracks' }
        ];
        onLayoutChange(actions.reduce(layoutReducer, layout));
        break;
      }
      case 'row': {
        const actions: LayoutAction[] = [
          {
            type: 'insertRow',
            payload: { index: dropDestination.rowLineIndex }
          },
          {
            type: 'moveItem',
            payload: {
              fromKey,
              toIndex:
                dropDestination.column +
                layout.columns * (dropDestination.rowLineIndex - 1)
            }
          },
          { type: 'pruneEmptyTracks' }
        ];
        onLayoutChange(actions.reduce(layoutReducer, layout));
        break;
      }
    }
    setDropDestination(null);
  };

  const handleDragLeave = (ev: React.DragEvent) => {
    if (ev.target !== containerRef.current) return;
    setDropDestination(dragRemovable ? { type: 'remove' } : null);
  };

  const handleDragEnd = (ev: React.DragEvent) => {
    if (dragRemovable && dropDestination?.type === 'remove') {
      const actions: LayoutAction[] = [
        { type: 'removeItem', payload: { key: fromKey! } },
        { type: 'pruneEmptyTracks' }
      ];
      onLayoutChange(actions.reduce(layoutReducer, layout));
    }
    setDropDestination(null);
    setFromKey(null);
  };

  return (
    <div
      ref={containerRef}
      style={
        {
          '--grid-template-columns': `repeat(${layout.columns}, ${100 / layout.columns}%)`,
          '--grid-template-rows': `repeat(${layout.rows}, ${100 / layout.rows}%)`
        } as React.CSSProperties
      }
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onDragLeave={handleDragLeave}
      onDragEnd={handleDragEnd}
      className={classnames(styles.gridContainer, className)}
    >
      {Object.keys(layout.positions).map(key => {
        const item = items.find(item => item.key === key);
        if (!item) throw new Error('No such grid item: ' + key);
        return (
          <div
            className={styles.cell}
            key={key}
            style={
              key in layout.positions
                ? { ...gridPositionToCss(layout.positions[key]) }
                : {}
            }
          >
            <div draggable onDragStart={ev => handleDragStart(key, ev)}>
              <RenderHeading value={item} />
            </div>
            <div className={styles.item}>
              <RenderItem value={item} />
            </div>
          </div>
        );
      })}
      <div
        className={styles.cellDropIndicator}
        style={
          dropDestination?.type === 'cell'
            ? {
                display: 'block',
                ...gridPositionToCss(dropDestination.position)
              }
            : {}
        }
      />
      <div className={styles.lineDropIndicator} style={gridLineStyle} />
    </div>
  );
};

export default GridContainer;
