import { useJobControls } from '../JobControls.tsx';
import { useSetAtom } from 'jotai';
import {
  type ListState,
  nextPreviousListAtom,
  useSelection
} from '#utils/searchList.ts';
import type { PluginJobSearchItem } from '@utrad-ical/circus-api-schema';
import u from '#components/utilities.module.css';
import Button from '#components/Button.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer
} from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView, {
  ResultIdsContext
} from '#components/SearchResultsView.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import React, { Fragment, useContext } from 'react';
import { useNavigate } from '@tanstack/react-router';
import styles from './PluginJobSearchResults.module.css';
import {
  Executer,
  FeedbackRenderer,
  JobId,
  PatientInfo,
  PluginRenderer,
  Status,
  Times
} from './SearchResultRenderer.tsx';

const Operation: DataGridRenderer<PluginJobSearchItem> = props => {
  const { value: job } = props;
  const actions = useJobControls(job);
  const ids = useContext(ResultIdsContext);
  const setNextPreviousList = useSetAtom(nextPreviousListAtom);
  const navigate = useNavigate();

  const handleViewClick = () => {
    setNextPreviousList(ids);
    navigate({ to: '/plugin-job/$jobId', params: { jobId: job.jobId } });
  };

  return (
    <Fragment>
      <Button
        icon="circus-series"
        size="small"
        variant="primary"
        onClick={handleViewClick}
      >
        View
      </Button>
      &thinsp;
      <DropdownButton
        size="small"
        title={<Icon icon="material-more_horiz" />}
        align="end"
        noCaret
        disabled={
          actions.isPending || (!actions.canCancel && !actions.canInvalidate)
        }
        onSelect={key =>
          key === 'cancel' ? actions.cancel() : actions.invalidate()
        }
      >
        <MenuItem eventKey="cancel" disabled={!actions.canCancel}>
          Cancel
        </MenuItem>
        <MenuItem eventKey="invalidate" disabled={!actions.canInvalidate}>
          Invalidate
        </MenuItem>
      </DropdownButton>
    </Fragment>
  );
};

const columns: DataGridColumnDefinition<PluginJobSearchItem>[] = [
  { caption: 'Plugin', className: 'plugin', renderer: PluginRenderer() },
  { caption: 'Patient', className: 'patient', renderer: PatientInfo },
  { caption: 'Job ID', className: 'job-id', renderer: JobId },
  { caption: 'Executed by', className: 'executed-by', renderer: Executer },
  {
    caption: 'Register/Finish',
    className: 'execution-time',
    renderer: Times('createdAt', 'finishedAt')
  },
  { caption: 'Status', className: styles.status, renderer: Status },
  { caption: 'FB', className: 'feedback', renderer: FeedbackRenderer },
  { caption: '', className: u.textRight, renderer: Operation }
];

const DataView: React.FC<{
  value: PluginJobSearchItem[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
}> = props => {
  const { value, selected, onSelectionChange } = props;
  return (
    <DataGrid
      className="plugin-job-search-result"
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

const PluginSearchResults: React.FC<{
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
