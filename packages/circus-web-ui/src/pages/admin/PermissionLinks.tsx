import React from 'react';
import { Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { Group, Plugin, Project } from '@utrad-ical/circus-api-schema';
import Icon from '#components/Icon.tsx';
import { allGroupsQuery } from '../../queries.ts';
import { type Axis, permissionColumns } from './permissions.ts';
import styles from './PermissionsAdmin.module.css';

export const PermissionLink = (props: { by: Axis; id: string }) => {
  const { by, id } = props;
  return (
    <Link
      className={styles.permissionLink}
      to="/admin/permissions"
      search={{ by, id }}
    >
      <Icon icon="material-admin_panel_settings" /> Permissions
    </Link>
  );
};

export const GroupPermissions = (props: { value: Group }) => {
  const { value } = props;
  return (
    <div className={styles.summary}>
      <small>
        Projects {value.readProjects.length} · Plug-ins{' '}
        {value.readPlugin.length}
      </small>
      <PermissionLink by="group" id={String(value.groupId)} />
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
    <div className={styles.summary}>
      <PermissionLink by={by} id={id} />{' '}
      <small>
        ({count} {count === 1 ? 'group' : 'groups'})
      </small>
    </div>
  );
};

export const PluginPermissions = (props: { value: Plugin }) => (
  <TargetPermissions by="plugin" id={props.value.pluginId} />
);
export const ProjectPermissions = (props: { value: Project }) => (
  <TargetPermissions by="project" id={props.value.projectId} />
);
