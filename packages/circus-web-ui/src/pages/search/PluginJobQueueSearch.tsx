import type { PluginJob } from '@utrad-ical/circus-api-schema';
import React from 'react';
import DataGrid, {
  type DataGridColumnDefinition
} from '#components/DataGrid.tsx';
import Icon from '#components/Icon.tsx';
import {
  JobId,
  PluginRenderer,
  Status,
  Times
} from './SearchResultRenderer.tsx';
import { useUrlList } from '#utils/searchList.ts';
import { listPages } from '#utils/searchPresets.ts';
import SearchResultsView, {
  makeSortOptions
} from '#components/SearchResultsView.tsx';

const sortOptions = makeSortOptions({
  jobId: 'job id'
});

const columns: DataGridColumnDefinition<PluginJob>[] = [
  { caption: 'Plugin', renderer: PluginRenderer() },
  { caption: 'Job ID', renderer: JobId },
  { caption: 'Registered', renderer: Times('createdAt') },
  { caption: 'Status', renderer: Status }
];

const DataView: React.FC<{ value: PluginJob[] }> = props => {
  const { value } = props;
  if (!value.length) {
    return <div>No plug-in job in execution queue.</div>;
  }
  return <DataGrid columns={columns} itemPrimaryKey="jobId" value={value} />;
};

const PluginJobQueueSearch: React.FC<{}> = props => {
  const list = useUrlList<PluginJob>({
    listName: 'pluginJobQueue',
    filter: {},
    ...listPages.pluginJobQueue
  });

  return (
    <div>
      <h1>
        <Icon icon="circus-case" /> Plug-in Job Queue
      </h1>
      <SearchResultsView
        list={list}
        primaryKey="jobId"
        sortOptions={sortOptions}
        dataView={DataView}
        refreshable
      />
    </div>
  );
};

export default PluginJobQueueSearch;
