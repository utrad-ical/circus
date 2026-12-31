import {
  jobQueueState,
  jobStage,
  type PluginJob
} from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { allPluginsQuery } from '../../queries.ts';
import TimeDisplay from '#components/TimeDisplay.tsx';
import Button from '#components/Button.tsx';
import DataGrid, {
  type DataGridColumnDefinition
} from '#components/DataGrid.tsx';
import Icon from '#components/Icon.tsx';
import { Executer, JobId, PluginRenderer } from './SearchResultRenderer.tsx';
import { useUrlList } from '#utils/searchList.ts';
import { listPages } from '#utils/searchPresets.ts';
import SearchResultsView from '#components/SearchResultsView.tsx';
import styles from './Status.module.css';
import { JobActions, JobPriority } from '../JobControls.tsx';

const useAnyPlugin = (pluginId: string) =>
  useSuspenseQuery(allPluginsQuery()).data.find(p => p.pluginId === pluginId);

const createGrid = (admin: boolean) => {
  const columns: DataGridColumnDefinition<PluginJob>[] = [
    {
      caption: 'Plug-in',
      renderer: PluginRenderer('lg', admin ? useAnyPlugin : undefined)
    },
    { caption: 'Job ID', renderer: JobId },
    ...(admin ? [{ caption: 'Executed by', renderer: Executer }] : []),
    {
      caption: 'Registered',
      renderer: ({ value }) => <TimeDisplay value={value.createdAt} />
    },
    {
      caption: 'Priority',
      renderer: ({ value }) => <JobPriority job={value} admin={admin} />
    },
    {
      caption: 'Runner',
      renderer: ({ value }) => <>{value.execution?.runnerId ?? '–'}</>
    },
    {
      caption: 'Status',
      renderer: ({ value }) => (
        <span className={styles.queue} data-state={jobQueueState(value)}>
          {jobStage(value)}
        </span>
      )
    },
    {
      renderer: function QueueActions({ value }) {
        const navigate = useNavigate();
        return (
          <JobActions
            job={value}
            admin={admin}
            view={() =>
              navigate({
                to: '/plugin-job/$jobId',
                params: { jobId: value.jobId }
              })
            }
          />
        );
      }
    }
  ];
  return function QueueGrid({ value }: { value: PluginJob[] }) {
    return value.length ? (
      <DataGrid value={value} columns={columns} itemPrimaryKey="jobId" />
    ) : (
      <p>No jobs in the queue.</p>
    );
  };
};
const GlobalGrid = createGrid(true);
const PersonalGrid = createGrid(false);

export const JobQueue = ({ admin = false }: { admin?: boolean }) => {
  const listName = admin ? 'globalJobQueue' : 'pluginJobQueue';
  const list = useUrlList<PluginJob>({
    listName,
    filter: {},
    refetchInterval: 2500,
    ...listPages[listName]
  });
  return (
    <SearchResultsView
      list={list}
      primaryKey="jobId"
      dataView={admin ? GlobalGrid : PersonalGrid}
    >
      <Button
        icon="material-autorenew"
        size="small"
        onClick={list.refresh}
        disabled={list.isFetching}
      >
        Refresh
      </Button>
    </SearchResultsView>
  );
};

const PluginJobQueueSearch = () => (
  <div>
    <h1>
      <Icon icon="circus-case" /> Plug-in Job Queue
    </h1>
    <JobQueue />
  </div>
);
export default PluginJobQueueSearch;
