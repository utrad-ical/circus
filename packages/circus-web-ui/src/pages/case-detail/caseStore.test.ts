import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer, {
  type CaseDetailAction,
  type CaseDetailState,
  canRedo,
  canUndo,
  change,
  current,
  initialState,
  redo,
  undo
} from './caseStore.ts';
import type { EditingData } from './revisionData.ts';

/** Editing data told apart by `n`, with a layout so that it can be changed */
const data = (n: number) =>
  ({
    n,
    layout: { columns: 1, rows: 1, positions: { a: 0 } },
    layoutItems: [{ key: 'a' }],
    activeLayoutKey: 'a'
  }) as unknown as EditingData;

const loaded: CaseDetailState = {
  ...initialState,
  history: [data(0)],
  currentHistoryIndex: 0
};

const run = (...actions: CaseDetailAction[]) => actions.reduce(reducer, loaded);
const n = (s: CaseDetailState) => (current(s) as any).n;

test('undo and redo', () => {
  const s1 = run(change({ newData: data(1) }), change({ newData: data(2) }));
  assert.equal(n(s1), 2);
  const s2 = reducer(reducer(s1, undo()), undo());
  assert.equal(n(s2), 0);
  assert.equal(canUndo(s2), false);
  assert.equal(n(reducer(s2, undo())), 0);
  const s3 = reducer(s2, redo());
  assert.equal(n(s3), 1);
  assert.equal(canRedo(s3), true);
});

test('changes with the same tag are coalesced', () => {
  const s = run(
    change({ newData: data(1), tag: 'layout' }),
    change({ newData: data(2), tag: 'layout' })
  );
  assert.deepEqual(
    s.history.map(h => (h as any).n),
    [0, 2]
  );
});

test('a change after undo starts a new item, dropping the undone ones', () => {
  const s = run(
    change({ newData: data(1), tag: 'layout' }),
    undo(),
    change({ newData: data(2), tag: 'layout' })
  );
  assert.deepEqual(
    s.history.map(h => (h as any).n),
    [0, 2]
  );
  assert.equal(canUndo(s), true);
  assert.equal(canRedo(s), false);
});

test('the history is limited', () => {
  const changes = Array.from({ length: 15 }, (_, i) =>
    change({ newData: data(i + 1) })
  );
  const s = run(...changes);
  assert.equal(s.history.length, 10);
  assert.equal(n(s), 15);
});
