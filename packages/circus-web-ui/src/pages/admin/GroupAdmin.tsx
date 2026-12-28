import {
  defaultGroupPrivileges,
  type Group,
  type GroupCreate
} from '@utrad-ical/circus-api-schema';
import Badge from '#components/Badge.tsx';
import { multiSelectEditor } from '#components/MultiSelect.tsx';
import * as et from '#components/editorTypes.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import { isPrivileged } from './permissions.ts';
import { GroupPermissions } from './PermissionLinks.tsx';
import React, { useMemo } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { globalPrivilegesQuery } from '../../queries.ts';
import EditorPage from './EditorPage.tsx';

const makeEmptyItem = (): GroupCreate => {
  return {
    groupName: 'untitled group',
    privileges: [...defaultGroupPrivileges],
    domains: [],
    writeDomains: [],
    downloadVolumeDomains: [],
    deleteDomains: [],
    readProjects: [],
    writeProjects: [],
    addSeriesProjects: [],
    viewPersonalInfoProjects: [],
    moderateProjects: [],
    readPlugin: [],
    executePlugin: [],
    manageJobs: [],
    inputPersonalFeedback: [],
    inputConsensualFeedback: [],
    manageFeedback: [],
    viewPersonalInfo: []
  };
};

const listColumns: DataGridColumnDefinition<Group>[] = [
  { key: 'groupName', caption: 'Group Name' },
  {
    caption: 'Privileges',
    className: 'privileges',
    renderer: ({ value: item }) => {
      return (
        <>
          {item.privileges.map((priv, i) => {
            const style = isPrivileged(priv) ? 'danger' : 'primary';
            return (
              <Badge key={i} variant={style}>
                {priv}
              </Badge>
            );
          })}
        </>
      );
    }
  },
  {
    caption: 'Readable Domains',
    className: 'domains',
    renderer: ({ value: item }) => (
      <>
        {item.domains.map((d, i) => (
          <Badge key={i}>{d}</Badge>
        ))}
      </>
    )
  }
];

const PrivilegeLabel = (props: { caption: string; privilege: string }) => {
  const { caption, privilege } = props;
  return isPrivileged(privilege) ? (
    <Badge variant="danger">{caption}</Badge>
  ) : (
    <>{caption}</>
  );
};

const GroupAdmin = () => {
  const { data: privList } = useSuspenseQuery(globalPrivilegesQuery());
  const editorProperties = useMemo(
    () => [
      { key: 'groupName', caption: 'Group Name', editor: et.text() },
      {
        key: 'privileges',
        caption: 'Global Privileges',
        editor: multiSelectEditor(
          Object.fromEntries(privList.map(p => [p.privilege, p])),
          { type: 'checkbox', renderer: PrivilegeLabel }
        )
      }
    ],
    [privList]
  );

  return (
    <EditorPage
      title="User Groups"
      icon="material-groups"
      resource={{ endPoint: 'admin/groups', primaryKey: 'groupId' }}
      editorProperties={editorProperties}
      listColumns={listColumns}
      makeEmptyItem={makeEmptyItem}
      targetName={item => item.groupName}
      listActions={GroupPermissions}
    />
  );
};

export default GroupAdmin;
