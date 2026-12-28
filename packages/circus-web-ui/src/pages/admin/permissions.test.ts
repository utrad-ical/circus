import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Group } from '@utrad-ical/circus-api-schema';
import {
  changesFor,
  copyPlugin,
  editMatrix,
  makeMatrix
} from './permissions.ts';

const group = (groupId: number): Group => ({
  groupId,
  groupName: 'Readers',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  domains: [],
  writeDomains: [],
  downloadVolumeDomains: [],
  deleteDomains: [],
  privileges: [],
  readProjects: [],
  writeProjects: [],
  addSeriesProjects: [],
  moderateProjects: [],
  viewPersonalInfoProjects: [],
  readPlugin: [],
  executePlugin: [],
  manageJobs: [],
  inputPersonalFeedback: [],
  inputConsensualFeedback: [],
  manageFeedback: [],
  viewPersonalInfo: []
});
const targets = ['a', 'b'].map(id => ({ id, name: id }));

test('column grants include Read, and clearing Read removes only the chosen row', () => {
  const userGroup = group(1);
  const plugins = makeMatrix('plugin', [userGroup], targets);
  const granted = editMatrix(plugins, true, undefined, 'executePlugin');
  const partial = editMatrix(granted, false, granted.rows[0], 'readPlugin');
  const projects = makeMatrix('project', [userGroup], targets);
  const edit = editMatrix(projects, true, projects.rows[0], 'writeProjects');
  const { count, groups } = changesFor([partial, edit]);
  assert.equal(count, 4);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].permissions, {
    readPlugin: ['b'],
    executePlugin: ['b'],
    readProjects: ['a'],
    writeProjects: ['a']
  });
  assert.equal(
    changesFor([editMatrix(granted, false, undefined, 'readPlugin')]).count,
    0
  );
});

test('Delete requires Write, while Download Volume only requires Read', () => {
  const domains = makeMatrix('domain', [group(1)], [targets[0]]);
  const withDelete = editMatrix(domains, true, undefined, 'deleteDomains');
  assert.deepEqual(
    withDelete.rows[0].granted,
    new Set(['domains', 'writeDomains', 'deleteDomains'])
  );
  const all = editMatrix(withDelete, true, undefined, 'downloadVolumeDomains');
  const readOnly = editMatrix(all, false, undefined, 'writeDomains');
  assert.deepEqual(
    readOnly.rows[0].granted,
    new Set(['domains', 'downloadVolumeDomains'])
  );
  assert.equal(
    changesFor([editMatrix(readOnly, false, undefined, 'domains')]).count,
    0
  );
});

test('copy replaces grants including personal info and preserves unrelated plug-ins', () => {
  const from = { ...group(1), readPlugin: ['a'], viewPersonalInfo: ['a'] };
  const to = { ...group(2), readPlugin: ['b', 'c'], executePlugin: ['b', 'c'] };
  const matrix = makeMatrix('plugin', [from, to, group(3)], [targets[1]]);
  const copied = copyPlugin(matrix, 'a');
  const { groups } = changesFor([copied]);
  assert.deepEqual(
    groups.map(g => [g.groupId, g.permissions]),
    [
      [1, { readPlugin: ['a', 'b'], viewPersonalInfo: ['a', 'b'] }],
      [2, { readPlugin: ['c'], executePlugin: ['c'] }]
    ]
  );
  assert.equal(changesFor([matrix]).count, 0);
});
