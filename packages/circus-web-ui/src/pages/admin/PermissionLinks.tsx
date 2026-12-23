import React from 'react';
import { Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { Group, Plugin, Project } from '@utrad-ical/circus-api-schema';
import { allGroupsQuery } from '../../queries.ts';
import { permissionColumns } from './permissions.ts';
import styles from './PermissionsAdmin.module.css';

export const GroupPermissions = (props: { value: Group }) => {
  const { value } = props;
  return (
    <div className={styles.summary}>
      <small>
        Projects {value.readProjects.length} · Plug-ins{' '}
        {value.readPlugin.length}
      </small>
      <Link
        to="/admin/permissions"
        search={{ by: 'group', id: String(value.groupId) }}
      >
        Edit permissions
      </Link>
    </div>
  );
};

const TargetPermissions = (props: { by: 'plugin' | 'project'; id: string }) => {
  const { by, id } = props;
  const { data: groups } = useSuspenseQuery(allGroupsQuery());
  const count = groups.filter(group =>
    permissionColumns[by].some(key => group[key].includes(id))
  ).length;
  return (
    <Link
      className={styles.summary}
      to="/admin/permissions"
      search={{ by, id }}
    >
      Edit permissions ({count} {count === 1 ? 'group' : 'groups'})
    </Link>
  );
};

export const PluginPermissions = (props: { value: Plugin }) => (
  <TargetPermissions by="plugin" id={props.value.pluginId} />
);
export const ProjectPermissions = (props: { value: Project }) => (
  <TargetPermissions by="project" id={props.value.projectId} />
);
