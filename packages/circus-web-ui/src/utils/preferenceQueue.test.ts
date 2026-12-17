import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPreferenceQueue } from './preferenceQueue.ts';

test('an earlier failure does not roll back a newer edit or other pending settings', async () => {
  const writes: unknown[] = [];
  const changes: unknown[] = [];
  const queue = createPreferenceQueue(
    async (key, value) => {
      writes.push([key, value]);
      return writes.length > 1;
    },
    (pending, key, ok) => changes.push([pending, key, ok])
  );
  queue.change('referenceLine', true);
  queue.change('theme', 'mode_black');
  queue.change('referenceLine', false);
  assert.deepEqual(writes, [['referenceLine', true]]);
  await queue.flush();
  assert.deepEqual(writes.slice(1), [
    ['theme', 'mode_black'],
    ['referenceLine', false]
  ]);
  assert.deepEqual(changes.slice(3), [
    [{ referenceLine: false }, 'theme', true],
    [{}, 'referenceLine', true]
  ]);
});

test('a rejected field is dropped without losing the other draft', async () => {
  const changes: unknown[] = [];
  const queue = createPreferenceQueue(
    async key => key !== 'theme',
    (draft, key, ok) => changes.push([draft, key, ok])
  );
  queue.change('theme', 'mode_black');
  queue.change('referenceLine', true);
  await queue.flush();
  assert.deepEqual(changes.slice(2), [
    [{ referenceLine: true }, 'theme', false],
    [{}, 'referenceLine', true]
  ]);
});

test('leaving the page flushes only the latest slider value', async () => {
  const values: unknown[] = [];
  const queue = createPreferenceQueue(
    async (_, value) => {
      values.push(value);
      return true;
    },
    () => {}
  );
  queue.change('initailAlphaForNewLabels', 0.3);
  queue.change('initailAlphaForNewLabels', 0.6);
  assert.equal(values.length, 0);
  await queue.flush();
  assert.deepEqual(values, [0.6]);
});
