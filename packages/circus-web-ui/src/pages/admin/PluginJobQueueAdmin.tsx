import type { PluginJob } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import React from 'react';
import AdminContainer from './AdminContainer.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import { useUrlList } from '#utils/searchList.ts';
import { listPages } from '#utils/searchPresets.ts';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import {
  Executer,
  JobId,
  PluginRenderer,
  Status,
  Times
} from '#pages/search/SearchResultRenderer.tsx';

const columns: DataGridColumnDefinition<PluginJob>[] = [
  { caption: 'Plugin', renderer: PluginRenderer() },
  { caption: 'Job ID', renderer: JobId },
  { caption: 'Executed by', renderer: Executer },
  { caption: 'Registered', renderer: Times('createdAt') },
  { caption: 'Status', renderer: Status }
];

const DataView: React.FC<{ value: PluginJob[] }> = props => {
  const { value } = props;
  if (!value.length) {
    return <Alert variant="info">No items in global queue.</Alert>;
  }
  return <DataGrid columns={columns} itemPrimaryKey="jobId" value={value} />;
};

const PluginJobQueueAdmin: React.FC<{}> = props => {
  const list = useUrlList<PluginJob>({
    listName: 'globalJobQueue',
    filter: {},
    ...listPages.globalJobQueue
  });

  return (
    <AdminContainer title="Plugin Job Queue" icon="material-pending_actions">
      <SearchResultsView list={list} primaryKey="jobId" dataView={DataView} />
    </AdminContainer>
  );
};

export default PluginJobQueueAdmin;
