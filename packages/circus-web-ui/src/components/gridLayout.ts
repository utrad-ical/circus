// The layout of the items of `GridContainer`, kept apart from the component
import { produce } from 'immer';

export interface PositionInfo {
  [key: string]: number;
}

/**
 * Describes the layout of this container.
 * Use `layoutReducer` to modify this object whenever possible.
 */
export interface LayoutInfo {
  /**
   * The number of columns of the container (>= 1).
   */
  columns: number;
  /**
   * The number of rows of the container (>= 1).
   */
  rows: number;
  /**
   * Holds the 0-based position of each item.
   * The top-left cell is `0`, the bottom-right cell is `(columns * rows) - 1`.
   */
  positions: PositionInfo;
}

interface LayoutActionPayload {
  insertItemAt: { key: string; x: number; y: number };
  insertItemToEmptyCell: { key: string };
  removeItem: { key: string };
  moveItem: { toIndex: number; fromKey: string };
  insertColumn: { index: number };
  insertRow: { index: number };
  removeColumn: { index: number };
  removeRow: { index: number };
  pruneEmptyColumns: null;
  pruneEmptyRows: null;
  pruneEmptyTracks: null;
  rearrange: { columns: number; rows: number };
}

export type LayoutAction = {
  [T in keyof LayoutActionPayload]: LayoutActionPayload[T] extends null
    ? { type: T }
    : { type: T; payload: LayoutActionPayload[T] };
}[keyof LayoutActionPayload];

/**
 * Use this reducer to create a new layout from the previous layout.
 * @param layout The current layout object (immutable).
 * @param action The action used to modify this layout object.
 */
export const layoutReducer = produce(
  (layout: LayoutInfo, action: LayoutAction): LayoutInfo | undefined => {
    const isEmpty = (x: number, y: number) =>
      Object.values(layout.positions).indexOf(x + y * layout.columns) < 0;

    switch (action.type) {
      case 'insertItemAt': {
        const { key, x, y } = action.payload;
        if (key in layout.positions)
          throw new Error('This item is already in the layout.');
        if (x < 0 || x >= layout.columns || y < 0 || y >= layout.rows)
          throw new Error('Invalid coordinte');
        const position = x + y * layout.columns;
        layout.positions[key] = position;
        break;
      }
      case 'insertItemToEmptyCell': {
        const { key } = action.payload;
        if (key in layout.positions)
          throw new Error('This item is already in the layout.');
        for (let p = 0; p < layout.columns * layout.rows; p++) {
          if (Object.values(layout.positions).indexOf(p) < 0) {
            // Insert into this empty cell
            layout.positions[key] = p;
            return;
          }
        }
        // Insert into a new row
        layout.positions[key] = layout.columns * layout.rows;
        layout.rows++;
        break;
      }
      case 'removeItem': {
        const { key } = action.payload;
        delete layout.positions[key];
        break;
      }
      case 'moveItem': {
        const { toIndex, fromKey } = action.payload;
        const positions = { ...layout.positions };
        const destKey = Object.keys(layout.positions).find(
          k => layout.positions[k] === toIndex
        );
        positions[fromKey] = toIndex;
        if (destKey) {
          // there is already something at the destination
          if (fromKey in layout.positions) {
            // swap
            positions[destKey] = layout.positions[fromKey];
          } else {
            // overwrite
            delete positions[destKey];
          }
        }
        layout.positions = positions;
        break;
      }
      case 'insertColumn': {
        const { index } = action.payload; // 1-based: see CSS Grid spec
        if (index < 1 || index > layout.columns + 1)
          throw new Error('Invalid line index');
        const positions: PositionInfo = {};
        Object.entries(layout.positions).forEach(([key, i]) => {
          const x = i % layout.columns;
          const y = Math.floor(i / layout.columns);
          const newX = x >= index - 1 ? x + 1 : x;
          positions[key] = newX + y * (layout.columns + 1);
        });
        layout.columns += 1;
        layout.positions = positions;
        break;
      }
      case 'insertRow': {
        const { index } = action.payload; // 1-based: see CSS Grid spec
        if (index < 1 || index > layout.rows + 1)
          throw new Error('Invalid line index');
        const positions: PositionInfo = {};
        Object.entries(layout.positions).forEach(([key, i]) => {
          const x = i % layout.columns;
          const y = Math.floor(i / layout.columns);
          const newY = y >= index - 1 ? y + 1 : y;
          positions[key] = x + newY * layout.columns;
        });
        layout.rows += 1;
        layout.positions = positions;
        break;
      }
      case 'removeColumn': {
        const { index } = action.payload; // 0-based
        if (index < 0 || index > layout.columns - 1)
          throw new Error('Invalid line index');
        if (layout.columns <= 1) throw new Error('Cannot remove last column');
        const positions: PositionInfo = {};
        Object.entries(layout.positions).forEach(([key, i]) => {
          const x = i % layout.columns;
          const y = Math.floor(i / layout.columns);
          if (x === index) throw new Error('Column not empty');
          const newX = x > index ? x - 1 : x;
          positions[key] = newX + y * (layout.columns - 1);
        });
        layout.columns -= 1;
        layout.positions = positions;
        break;
      }
      case 'removeRow': {
        const { index } = action.payload; // 0-based
        if (index < 0 || index > layout.rows - 1)
          throw new Error('Invalid line index');
        if (layout.rows <= 1) throw new Error('Cannot remove last row');
        const positions: PositionInfo = {};
        Object.entries(layout.positions).forEach(([key, i]) => {
          const x = i % layout.columns;
          const y = Math.floor(i / layout.columns);
          if (y === index) throw new Error('Row not empty');
          const newY = y > index ? y - 1 : y;
          positions[key] = x + newY * layout.columns;
        });
        layout.rows -= 1;
        layout.positions = positions;
        break;
      }
      case 'pruneEmptyColumns': {
        if (layout.columns <= 1) return layout;
        let current = layout;
        for (let x = layout.columns - 1; x >= 0; x--) {
          if (range(0, layout.rows - 1).every(y => isEmpty(x, y))) {
            current = layoutReducer(current, {
              type: 'removeColumn',
              payload: { index: x }
            });
            if (current.columns <= 1) break;
          }
        }
        return current;
      }
      case 'pruneEmptyRows': {
        if (layout.rows <= 1) return layout;
        let current = layout;
        for (let y = layout.rows - 1; y >= 0; y--) {
          if (range(0, layout.columns - 1).every(x => isEmpty(x, y))) {
            current = layoutReducer(current, {
              type: 'removeRow',
              payload: { index: y }
            });
          }
          if (current.rows <= 1) break;
        }
        return current;
      }
      case 'pruneEmptyTracks': {
        const actions: LayoutAction[] = [
          { type: 'pruneEmptyColumns' },
          { type: 'pruneEmptyRows' }
        ];
        return actions.reduce(layoutReducer, layout);
      }
      case 'rearrange': {
        // Arranges all visible items from the top-left corner.
        // If there are not enough cells, remaining items will be ignored.
        const { columns, rows } = action.payload;
        const entries = Object.entries(layout.positions)
          .slice()
          .sort((a, b) => a[1] - b[1]);
        const positions: PositionInfo = {};
        let counter = 0;
        entries.slice(0, columns * rows).forEach(([key]) => {
          positions[key] = counter++;
        });
        return { columns, rows, positions };
      }
    }
  }
);

const range = (from: number, to: number) => {
  const result = [];
  for (let i = from; i <= to; i++) result.push(i);
  return result;
};
