import { MyListRowButton } from '#components/MyListStar.tsx';
import { useAccessiblePlugin } from '#utils/accessible.ts';
import { useJobControls } from '../JobControls.tsx';
import { type ListState, useSelection } from '#utils/searchList.ts';
import type { PluginJobSearchItem } from '@utrad-ical/circus-api-schema';
import type {
  DataGridColumnDefinition,
  DataGridRenderer,
  RowLinkProps
} from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import React, { type FC } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ResultActions,
  resultLinkProps,
  ResultName,
  useRememberResults
} from './ResultRow.tsx';
import styles from './SearchResults.module.css';
import {
  Executer,
  FeedbackRenderer,
  PatientInfo,
  Status,
  Times
} from './SearchResultRenderer.tsx';

const Operation: DataGridRenderer<PluginJobSearchItem> = props => {
  const { value: job } = props;
  const actions = useJobControls(job);
  return (
    <>
      <MyListRowButton
        resourceType="pluginJobs"
        resourceId={job.jobId}
        myListIds={job.myListIds}
      />
      <ResultActions ids={{ 'Job ID': job.jobId }}>
        <MenuItem
          disabled={actions.isPending || !actions.canCancel}
          onClick={() => actions.cancel()}
        >
          Cancel
        </MenuItem>
        <MenuItem
          disabled={actions.isPending || !actions.canInvalidate}
          onClick={() => actions.invalidate()}
        >
          Invalidate
        </MenuItem>
      </ResultActions>
    </>
  );
};

const PluginName: DataGridRenderer<PluginJobSearchItem> = ({ value }) => {
  const plugin = useAccessiblePlugin(value.pluginId);
  return (
    <ResultName
      name={plugin?.pluginName ?? value.pluginId}
      description={plugin?.description}
      icon={plugin?.icon}
      version={plugin?.version}
    />
  );
};

const JobLink = (props: RowLinkProps<PluginJobSearchItem>) => {
  const { value, className, children } = props;
  const remember = useRememberResults();
  return (
    <Link
      className={className}
      to="/plugin-job/$jobId"
      params={{ jobId: value.jobId }}
      {...resultLinkProps(remember)}
    >
      {children}
    </Link>
  );
};

const columns: DataGridColumnDefinition<PluginJobSearchItem>[] = [
  {
    caption: 'Plug-in',
    className: styles.plugin,
    renderer: PluginName,
    width: '21%'
  },
  {
    caption: 'Patient',
    className: styles.patient,
    width: 'minmax(0, 1fr)',
    renderer: PatientInfo
  },
  {
    caption: 'Executed by',
    className: styles.executor,
    width: 'clamp(108px, 20% - 80px, 210px)',
    renderer: Executer
  },
  {
    caption: 'Register/Finish',
    className: styles.times,
    width: '10em',
    renderer: Times('createdAt', 'finishedAt')
  },
  {
    caption: 'Status',
    className: styles.status,
    width: '7em',
    renderer: Status
  },
  {
    caption: 'FB',
    className: styles.feedback,
    width: '4em',
    renderer: FeedbackRenderer
  }
];

const DataView: FC<{
  value: PluginJobSearchItem[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
}> = props => {
  const { value, selected, onSelectionChange } = props;
  return (
    <DataGrid
      className={styles.jobs}
      label="Plug-in jobs"
      rowLink={JobLink}
      actions={Operation}
      columns={columns}
      itemPrimaryKey="jobId"
      value={value}
      itemSelectable={true}
      selectedItems={selected}
      onSelectionChange={onSelectionChange}
    />
  );
};

const { sortOptions } = searchPages.pluginJob;

const PluginSearchResults: FC<{
  list: ListState<PluginJobSearchItem>;
  refreshable?: boolean;
}> = props => {
  const { list, refreshable = true } = props;
  const { selected } = useSelection(list.listName);

  return (
    <SearchResultsView
      list={list}
      primaryKey="jobId"
      sortOptions={sortOptions}
      dataView={DataView}
      refreshable={refreshable}
    >
      {selected.length > 0 && (
        <>
          <MyListDropdown
            resourceType="pluginJobs"
            resourceIds={selected}
            list={list}
          />
        </>
      )}
    </SearchResultsView>
  );
};

export default PluginSearchResults;
