import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commandDeps, runCommand } from '../test/command.ts';
import showArgs from './mylist-show.args.ts';
import show from './mylist-show.ts';
import listArgs from './mylist-list.args.ts';
import list from './mylist-list.ts';
import createArgs from './mylist-create.args.ts';
import create from './mylist-create.ts';
import itemsArgs from './mylist-items.args.ts';
import items from './mylist-items.ts';

test('lists owned and shared lists, and prints only IDs with show --ids', async t => {
  const log = t.mock.method(console, 'log', () => {});
  const own = {
    resourceType: 'clinicalCases',
    myListId: 'mine',
    name: 'Examples',
    createdAt: '2026-11-19T00:00:00.000Z'
  };
  const shared = { ...own, myListId: 'shared', name: 'Review' };
  const deps = commandDeps({
    getFetch: () => async path => {
      if (path === 'login-info/full')
        return Response.json({
          myLists: [own],
          sharedMyLists: [{ owner: 'alice@example.com', sharedMyList: shared }]
        });
      assert.equal(path, 'mylists/shared');
      return Response.json({ ...shared, resourceIds: ['A', 'B'] });
    }
  });
  await runCommand('mylist', listArgs, list, [], deps);
  const table = log.mock.calls[0].arguments[0];
  assert.match(table, /mine\s+Examples/);
  assert.match(table, /shared\s+Review\s+alice@example.com/);
  await runCommand('mylist', showArgs, show, ['shared', '--ids'], deps);
  assert.deepEqual(
    log.mock.calls.slice(1).map(c => c.arguments[0]),
    ['A', 'B']
  );
});

test('creates a private list and changes only the specified items', async t => {
  const log = t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const requests: unknown[] = [];
  const deps = commandDeps({
    getFetch: () => async (path, init) => {
      requests.push([path, init?.method, JSON.parse(String(init?.body))]);
      return Response.json(
        path === 'mylists' ? { myListId: 'new' } : { changedCount: 1 }
      );
    }
  });
  await runCommand('mylist', createArgs, create, ['job', 'Test'], deps);
  assert.equal(log.mock.calls[0].arguments[0], 'new');
  for (const op of ['add', 'remove'] as const)
    await runCommand(
      'mylist',
      itemsArgs(op),
      items(op),
      ['new', 'abc', 'abc'],
      deps
    );
  assert.equal(log.mock.callCount(), 1);
  assert.deepEqual(requests, [
    [
      'mylists',
      'POST',
      { name: 'Test', resourceType: 'pluginJobs', public: false }
    ],
    ['mylists/new/items', 'PATCH', { operation: 'add', resourceIds: ['abc'] }],
    [
      'mylists/new/items',
      'PATCH',
      { operation: 'remove', resourceIds: ['abc'] }
    ]
  ]);
});
