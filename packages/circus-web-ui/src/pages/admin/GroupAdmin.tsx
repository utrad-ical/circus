import type {
  Group,
  GroupCreate,
  Project
} from '@utrad-ical/circus-api-schema';
import Badge from '#components/Badge.tsx';
import { multiSelectEditor } from '#components/MultiSelect.tsx';
import * as et from '#components/editorTypes.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import PluginSelectorMultiple from '#components/PluginSelectorMultiple.tsx';
import ProjectSelectorMultiple from '#components/ProjectSelectorMultiple.tsx';
import React, { useMemo } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
  allPluginsQuery,
  allProjectsQuery,
  domainsQuery,
  globalPrivilegesQuery
} from '../../queries.ts';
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

const GroupAdmin: React.FC<any> = props => {
  const { data: domains } = useSuspenseQuery(domainsQuery());
  const { data: privList } = useSuspenseQuery(globalPrivilegesQuery());
  const { data: projects } = useSuspenseQuery(allProjectsQuery());
  const { data: plugins } = useSuspenseQuery(allPluginsQuery());

  const editorProperties = useMemo<any>(() => {
    const privileges: { [name: string]: string } = {};
    for (const p of privList) privileges[p.privilege] = p.caption;

    const projectOptions = projects.map(project => ({
      projectId: project.projectId,
      project
    }));
    const projectSelect: React.FC<any> = props => (
      <ProjectSelectorMultiple projects={projectOptions} {...props} />
    );

    const pluginOptions = plugins.map(plugin => ({
      pluginId: plugin.pluginId,
      plugin
    }));
    const pluginSelect: React.FC<any> = props => (
      <PluginSelectorMultiple plugins={pluginOptions} {...props} />
    );
    return [
      [
        { key: 'groupName', caption: 'Group Name', editor: et.text() }, // 0
        {
          key: 'privileges',
          caption: 'Privileges',
          editor: multiSelectEditor(privileges, { type: 'checkbox' })
        },
        {
          key: 'domains',
          caption: 'Accessible Domains',
          editor: multiSelectEditor(domains, { type: 'checkbox' })
        }
      ],
      [
        {
          key: 'readProjects',
          caption: 'Read Cases',
          editor: projectSelect
        },
        {
          key: 'writeProjects',
          caption: 'Write New Cases',
          editor: projectSelect
        },
        {
          key: 'addSeriesProjects',
          caption: 'Add Series',
          editor: projectSelect
        },
        {
          key: 'viewPersonalInfoProjects',
          caption: 'View Personal Info',
          editor: projectSelect
        },
        {
          key: 'moderateProjects',
          caption: 'Moderate Cases',
          editor: projectSelect
        }
      ],
      [
        {
          key: 'readPlugin',
          caption: 'Read Results',
          editor: pluginSelect
        },
        {
          key: 'executePlugin',
          caption: 'Execute New Plug-in Jobs',
          editor: pluginSelect
        },
        {
          key: 'manageJobs',
          caption: 'Manage Plug-in Jobs',
          editor: pluginSelect
        },
        {
          key: 'inputPersonalFeedback',
          caption: 'Input Personal Feedback',
          editor: pluginSelect
        },
        {
          key: 'inputConsensualFeedback',
          caption: 'Input Consensual Feedback',
          editor: pluginSelect
        },
        {
          key: 'manageFeedback',
          caption: 'Manage Feedback',
          editor: pluginSelect
        },
        {
          key: 'viewPersonalInfo',
          caption: 'View Personal Info',
          editor: pluginSelect
        }
      ]
    ];
  }, [domains, privList, projects, plugins]);

  return (
    <EditorPage
      title="User Groups"
      icon="material-groups"
      searchName="admin-group"
      resource={{ endPoint: 'admin/groups', primaryKey: 'groupId' }}
      editorProperties={editorProperties}
      listColumns={listColumns}
      makeEmptyItem={makeEmptyItem}
      targetName={item => item.groupName}
      subtitles={[
        { icon: 'material-radio_button_checked', title: 'General' },
        { icon: 'circus-case', title: 'CIRCUS DB (Project based preferences)' },
        { icon: 'circus-job', title: 'CIRCUS CS (Plug-in based preferences)' }
      ]}
    />
  );
};

export default GroupAdmin;
