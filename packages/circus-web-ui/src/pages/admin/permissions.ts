import {
  csRoleNames,
  domainRoleNames,
  type Group,
  type IconDefinition,
  type PermissionPatch,
  type PermissionsUpdate,
  type Plugin,
  type Project
} from '@utrad-ical/circus-api-schema';

export type Axis = 'group' | 'domain' | 'project' | 'plugin';

export const isPrivileged = (name: string) =>
  name === 'manageServer' || name === 'manageUsers' || name === 'issueOnetime';

export type Permission = keyof PermissionPatch;
export const labels = {
  domains: 'Read',
  writeDomains: 'Write',
  downloadVolumeDomains: 'Download Volume',
  deleteDomains: 'Delete',
  readPlugin: 'Read',
  executePlugin: 'Execute',
  manageJobs: 'Manage Jobs',
  inputPersonalFeedback: 'Personal Feedback',
  inputConsensualFeedback: 'Consensual Feedback',
  manageFeedback: 'Manage Feedback',
  viewPersonalInfo: 'View Personal Info',
  readProjects: 'Read',
  writeProjects: 'Write',
  addSeriesProjects: 'Add Series',
  moderateProjects: 'Moderate',
  viewPersonalInfoProjects: 'View Personal Info'
} satisfies Record<Permission, string>;

export type Target = { id: string; name: string; icon?: IconDefinition };
export type Row = {
  group: Group;
  target: Target;
  granted: Set<Permission>;
};
export type Matrix = {
  kind: Exclude<Axis, 'group'>;
  columns: readonly Permission[];
  rows: Row[];
};

const projectColumns = [
  'readProjects',
  'writeProjects',
  'addSeriesProjects',
  'moderateProjects',
  'viewPersonalInfoProjects'
] as const;

export const permissionColumns = {
  domain: domainRoleNames,
  plugin: csRoleNames,
  project: projectColumns
};

export const groupTarget = (g: Group): Target => ({
  id: String(g.groupId),
  name: g.groupName
});
export const pluginTarget = (p: Plugin): Target => ({
  id: p.pluginId,
  name: `${p.pluginName} v${p.version}`,
  icon: p.icon
});
export const projectTarget = (p: Project): Target => ({
  id: p.projectId,
  name: p.projectName,
  icon: p.icon
});

export const makeMatrix = (
  kind: Matrix['kind'],
  groups: Group[],
  targets: Target[]
): Matrix => {
  // One axis always has a single item. Keep the original group for diffs and conflict detection.
  const columns: readonly Permission[] = permissionColumns[kind];
  const rows = groups.flatMap(group =>
    targets.map(target => ({
      group,
      target,
      granted: new Set(columns.filter(key => group[key].includes(target.id)))
    }))
  );
  return { kind, columns, rows };
};

export const editMatrix = (
  matrix: Matrix,
  checked: boolean,
  row?: Row,
  key?: Permission
): Matrix => {
  const { columns, rows } = matrix;
  // Read is the first column in every matrix.
  const read = columns[0];
  return {
    ...matrix,
    rows: rows.map(item => {
      if (row && item !== row) return item;
      const granted = new Set(item.granted);
      if (!key || (!checked && key === read))
        return { ...item, granted: new Set(checked ? columns : []) };
      if (checked) {
        granted.add(read).add(key);
        if (key === 'deleteDomains') granted.add('writeDomains');
      } else {
        granted.delete(key);
        if (key === 'writeDomains') granted.delete('deleteDomains');
      }
      return { ...item, granted };
    })
  };
};

export const copyPlugin = (matrix: Matrix, sourceId: string): Matrix => ({
  ...matrix,
  rows: matrix.rows.map(row => ({
    ...row,
    granted: new Set(
      matrix.columns.filter(key => row.group[key].includes(sourceId))
    )
  }))
});

export const changed = (row: Row, key: Permission) =>
  row.granted.has(key) !== row.group[key].includes(row.target.id);

export const changesFor = (matrices: Matrix[]) => {
  const updates = new Map<number, PermissionsUpdate['groups'][number]>();
  let count = 0;
  for (const { columns, rows } of matrices) {
    for (const row of rows) {
      const { group, target, granted } = row;
      for (const key of columns) {
        if (!changed(row, key)) continue;
        count++;
        const { groupId, updatedAt } = group;
        if (!updates.has(groupId))
          updates.set(groupId, { groupId, updatedAt, permissions: {} });
        const { permissions } = updates.get(groupId)!;
        const ids = permissions[key] ?? group[key];
        permissions[key] = granted.has(key)
          ? [...ids, target.id]
          : ids.filter(id => id !== target.id);
      }
    }
  }
  return { count, groups: [...updates.values()] };
};
