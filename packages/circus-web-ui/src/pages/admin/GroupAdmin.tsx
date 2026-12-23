import type { Group, GroupCreate } from '@utrad-ical/circus-api-schema';
import Badge from '#components/Badge.tsx';
import { multiSelectEditor } from '#components/MultiSelect.tsx';
import * as et from '#components/editorTypes.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import { GroupPermissions } from './PermissionLinks.tsx';
import React, { useMemo } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { domainsQuery, globalPrivilegesQuery } from '../../queries.ts';
import EditorPage from './EditorPage.tsx';

const makeEmptyItem = (): GroupCreate => {
  return {
    groupName: 'untitled group',
    privileges: [],
    domains: [],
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
            const style = priv === 'manageServer' ? 'danger' : 'primary';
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
    caption: 'Accessible Series Domains',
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

const GroupAdmin = () => {
  const { data: domains } = useSuspenseQuery(domainsQuery());
  const { data: privList } = useSuspenseQuery(globalPrivilegesQuery());
  const editorProperties = useMemo(
    () => [
      { key: 'groupName', caption: 'Group Name', editor: et.text() },
      {
        key: 'privileges',
        caption: 'Global Privileges',
        editor: multiSelectEditor(
          Object.fromEntries(privList.map(p => [p.privilege, p.caption])),
          { type: 'checkbox' }
        )
      },
      {
        key: 'domains',
        caption: 'Accessible Domains',
        editor: multiSelectEditor(domains, { type: 'checkbox' })
      }
    ],
    [domains, privList]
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
