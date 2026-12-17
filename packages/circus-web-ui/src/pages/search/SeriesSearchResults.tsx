import { MyListRowButton } from '#components/MyListStar.tsx';
import type { SeriesSearchItem } from '@utrad-ical/circus-api-schema';
import { Link } from '@tanstack/react-router';
import { ResultActions, resultLinkProps } from './ResultRow.tsx';
import styles from './SearchResults.module.css';
import { confirm, modal } from '#components/dialogs.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer,
  RowLinkProps
} from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import CsVolumeDownloadModal from '#components/CsVolumeDownloadModal.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import Tooltip from '#components/Tooltip.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import * as mr from 'multi-integer-range';
import React, { type FC } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateLists,
  type ListState,
  useSelection
} from '#utils/searchList.ts';
import { showMessage } from '#utils/messages.ts';
import { api } from '#utils/api.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import {
  Modality,
  PatientInfo,
  Times,
  UidDisplay
} from './SearchResultRenderer.tsx';

const Operation: DataGridRenderer<SeriesSearchItem> = props => {
  const { value: series } = props;
  const loginmanager = useLoginManager();
  const queryClient = useQueryClient();
  const user = useLoginUser()!;
  const canDownload = user.globalPrivileges.includes('downloadVolume');
  const canDelete = user.globalPrivileges.includes('manageServer');

  // Opened at the top level, not inside the row
  const handleDownload = () =>
    modal(
      ({ onResolve }) => (
        <CsVolumeDownloadModal
          series={[
            { seriesUid: series.seriesUid, partialVolumeDescriptor: 'auto' }
          ]}
          editableSeries
          onClose={() => onResolve(null)}
        />
      ),
      { cancelable: false, size: 'large' }
    );

  const handleDelete = async (seriesUid: string, series: SeriesSearchItem) => {
    const ans = await confirm(
      <>
        Are you sure you want to delete this series? This cannot be undone.
        <DataGrid
          className="series-search-result"
          itemPrimaryKey="seriesUid"
          columns={summaryColumns}
          value={[series]}
          itemSelectable={false}
        />
      </>
    );
    if (!ans) return;
    try {
      await api(`/series/${seriesUid}`, {
        method: 'delete',
        handleErrors: [400]
      });
      showMessage(
        <>
          Deleted the following series.
          <DataGrid
            className="series-search-result"
            itemPrimaryKey="seriesUid"
            columns={summaryColumns}
            value={[series]}
            itemSelectable={false}
          />
        </>,
        'warning',
        { short: true }
      );
    } catch (err: any) {
      showMessage(<>Failed to delete: {err.response.data.error}</>, 'danger');
    }
    loginmanager.refreshUserInfo(true);
    invalidateLists(queryClient, 'series');
  };

  return (
    <>
      <MyListRowButton
        resourceType="series"
        resourceId={series.seriesUid}
        myListIds={series.myListIds}
      />
      <ResultActions
        ids={{ 'Series UID': series.seriesUid, 'Study UID': series.studyUid }}
      >
        <MenuItem href={`/new-case/${series.seriesUid}`}>
          <strong className={styles.create}>
            <Icon icon="circus-case" /> New Case
          </strong>
        </MenuItem>
        <MenuItem href={`/new-job/${series.seriesUid}`}>
          <strong className={styles.create}>
            <Icon icon="circus-job" /> New Job
          </strong>
        </MenuItem>
        <MenuItem divider />
        <MenuItem onSelect={handleDownload} disabled={!canDownload}>
          <Icon icon="material-download_2" size="sm" /> Download
        </MenuItem>
        {canDelete && (
          <MenuItem onClick={() => handleDelete(series.seriesUid, series)}>
            <Icon icon="material-delete" size="sm" /> Delete
          </MenuItem>
        )}
      </ResultActions>
    </>
  );
};

const formatRanges = (ranges: mr.MIR) => {
  const format = ([start, end]: mr.Range) =>
    start === end ? String(start) : `${start}–${end}`;
  if (ranges.length <= 6) return ranges.map(format).join(', ');
  return [...ranges.slice(0, 5).map(format), '…', format(ranges.at(-1)!)].join(
    ', '
  );
};

const images: DataGridColumnDefinition<SeriesSearchItem> = {
  caption: 'Images',
  key: 'images',
  className: styles.images,
  width: 'minmax(5em, max-content)',
  renderer: ({ value }) => {
    const ranges = mr.initialize(value.images);
    const count = mr.length(ranges);
    const split = ranges.length > 1;
    if (!count || (!split && mr.min(ranges) === 1))
      return <span className={styles.imageCount}>{count}</span>;

    const label = split ? 'Non-consecutive image numbers' : 'Image numbers';
    const numbers = formatRanges(ranges);
    return (
      <Tooltip
        delay={200}
        content={
          <>
            {label}
            <br />
            {numbers}
          </>
        }
      >
        <span className={styles.imageCount}>
          {count}
          <span role="img" aria-label={`${label}: ${numbers}`}>
            <Icon
              icon={split ? 'circus-nonconsecutive' : 'material-info'}
              className={split ? styles.nonconsecutive : styles.info}
            />
          </span>
        </span>
      </Tooltip>
    );
  }
};

const summaryColumns: DataGridColumnDefinition<SeriesSearchItem>[] = [
  { className: 'modality', renderer: Modality },
  { caption: 'Patient', className: 'patient', renderer: PatientInfo },
  { caption: 'Series Desc', key: 'seriesDescription' },
  { caption: 'UID', key: 'seriesUid', renderer: UidDisplay },
  images
];

const SeriesLink = (props: RowLinkProps<SeriesSearchItem>) => {
  const { value, className, children } = props;
  return (
    <Link
      className={className}
      to="/series/$uid"
      params={{ uid: value.seriesUid }}
      {...resultLinkProps()}
    >
      {children}
    </Link>
  );
};

const columns: DataGridColumnDefinition<SeriesSearchItem>[] = [
  { className: styles.modality, width: '4.4em', renderer: Modality },
  {
    caption: 'Patient',
    className: styles.patient,
    width: '37%',
    renderer: PatientInfo
  },
  {
    caption: 'Series Desc',
    className: styles.description,
    width: 'minmax(0, 1fr)',
    renderer: ({ value }) => (
      <span className={styles.clamp} title={value.seriesDescription}>
        {value.seriesDescription}
      </span>
    )
  },
  images,
  {
    caption: 'Series/Import date',
    className: styles.times,
    width: '10em',
    renderer: Times('seriesDate', 'createdAt')
  }
];

const DataView: FC<{
  value: SeriesSearchItem[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
}> = props => {
  const { value, selected, onSelectionChange } = props;
  return (
    <DataGrid
      className={styles.series}
      label="Series"
      rowLink={SeriesLink}
      actions={Operation}
      itemPrimaryKey="seriesUid"
      columns={columns}
      value={value}
      itemSelectable={true}
      selectedItems={selected}
      onSelectionChange={onSelectionChange}
    />
  );
};

const { sortOptions } = searchPages.series;

const SeriesSearchResults: FC<{
  list: ListState<SeriesSearchItem>;
  refreshable?: boolean;
}> = props => {
  const { list, refreshable = true } = props;
  const { selected } = useSelection(list.listName);

  return (
    <SearchResultsView
      list={list}
      primaryKey="seriesUid"
      sortOptions={sortOptions}
      dataView={DataView}
      refreshable={refreshable}
    >
      {selected.length > 0 && (
        <>
          <MyListDropdown
            resourceType="series"
            resourceIds={selected}
            list={list}
          />
        </>
      )}
    </SearchResultsView>
  );
};

export default SeriesSearchResults;
