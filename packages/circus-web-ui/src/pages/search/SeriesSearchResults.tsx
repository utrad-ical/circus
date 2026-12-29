import { MyListRowButton } from '#components/MyListStar.tsx';
import type { SeriesSearchItem } from '@utrad-ical/circus-api-schema';
import { Link } from '@tanstack/react-router';
import { ResultActions, resultLinkProps } from './ResultRow.tsx';
import styles from './SearchResults.module.css';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import { CopyableValue, Field, FieldList } from '#components/FieldList.tsx';
import { DialogBody, DialogFooter, DialogHeader } from '#components/Dialog.tsx';
import Select from '#components/Select.tsx';
import { confirm, modal } from '#components/dialogs.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer,
  RowLinkProps
} from '#components/DataGrid.tsx';
import CsVolumeDownloadModal from '#components/CsVolumeDownloadModal.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView, {
  createResultGrid
} from '#components/SearchResultsView.tsx';
import Tooltip from '#components/Tooltip.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import * as mr from 'multi-integer-range';
import React, { type FC, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateLists,
  type ListState,
  useSelection
} from '#utils/searchList.ts';
import { showMessage } from '#utils/messages.ts';
import { api } from '#utils/api.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { domainsQuery } from '../../queries.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import { canModerateCases, canExecuteJobs } from '#utils/permissions.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { Modality, PatientInfo, Times } from './SearchResultRenderer.tsx';

const Operation: DataGridRenderer<SeriesSearchItem> = props => {
  const { value: series } = props;
  const loginmanager = useLoginManager();
  const queryClient = useQueryClient();
  const user = useLoginUser()!;
  const canCreateCase = user.accessibleProjects.some(canModerateCases);
  const canCreateJob = user.accessiblePlugins.some(canExecuteJobs);
  const canDownload = user.downloadVolumeDomains.includes(series.domain);
  const canDelete = user.deleteDomains.includes(series.domain);
  const canChangeDomain = user.globalPrivileges.includes('manageServer');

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

  const handleChangeDomain = async () => {
    const domains = await queryClient
      .fetchQuery(domainsQuery())
      .catch(() => null);
    if (!domains) return;
    if (!domains.some(domain => domain !== series.domain)) {
      showMessage('No other domain is configured.', 'warning');
      return;
    }
    const domain = await modal<string | null>(({ onResolve }) => (
      <ChangeDomainDialog
        series={series}
        domains={domains}
        onResolve={onResolve}
      />
    ));
    if (!domain) return;
    try {
      await api(`series/${series.seriesUid}/domain`, {
        method: 'PATCH',
        data: { domain },
        handleErrors: true
      });
      showMessage(`Moved series to ${domain}.`, 'success', { short: true });
      for (const prefix of ['series', 'cases', 'plugin-jobs'])
        invalidateLists(queryClient, prefix);
    } catch (error) {
      const message =
        error instanceof ApiHttpError &&
        (error.response.data as { error?: string })?.error;
      showMessage(message || apiErrorMessage(error), 'danger');
    }
  };

  const handleDelete = async () => {
    const ans = await confirm(
      <>
        Are you sure you want to delete this series? This cannot be undone.
        <SeriesSummary series={series} />
      </>
    );
    if (!ans) return;
    try {
      await api(`/series/${series.seriesUid}`, {
        method: 'delete',
        handleErrors: [400]
      });
      showMessage('Series deleted.', 'warning', { short: true });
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
        afterIds={
          (canChangeDomain || canDelete) && (
            <>
              {canChangeDomain && (
                <MenuItem danger onSelect={handleChangeDomain}>
                  <Icon icon="material-swap_horiz" size="sm" /> Change Domain
                </MenuItem>
              )}
              {canDelete && (
                <MenuItem danger onClick={handleDelete}>
                  <Icon icon="material-delete" size="sm" /> Delete
                </MenuItem>
              )}
            </>
          )
        }
      >
        <MenuItem
          disabled={!canCreateCase}
          href={canCreateCase ? `/new-case/${series.seriesUid}` : undefined}
        >
          <strong className={styles.create}>
            <Icon icon="circus-case" /> New Case
          </strong>
        </MenuItem>
        <MenuItem
          disabled={!canCreateJob}
          href={canCreateJob ? `/new-job/${series.seriesUid}` : undefined}
        >
          <strong className={styles.create}>
            <Icon icon="circus-job" /> New Job
          </strong>
        </MenuItem>
        <MenuItem divider />
        <MenuItem onSelect={handleDownload} disabled={!canDownload}>
          <Icon icon="material-download_2" size="sm" /> Download
        </MenuItem>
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

const ImageCount = (props: { value: SeriesSearchItem }) => {
  const { value } = props;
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
};

const SeriesSummary = (props: { series: SeriesSearchItem }) => {
  const { series } = props;
  return (
    <FieldList className={styles.seriesSummary}>
      <Field label="Modality">
        <Modality value={series} />
      </Field>
      <Field label="Patient">
        <PatientInfo value={series} />
      </Field>
      <Field label="Series Desc">{series.seriesDescription || '—'}</Field>
      <Field label="Images">
        <ImageCount value={series} />
      </Field>
      <Field label="Series UID">
        <CopyableValue mono value={series.seriesUid} />
      </Field>
      <Field label="Study UID">
        <CopyableValue mono value={series.studyUid} />
      </Field>
    </FieldList>
  );
};

const ChangeDomainDialog = (props: {
  series: SeriesSearchItem;
  domains: string[];
  onResolve: (domain: string | null) => void;
}) => {
  const { series, domains, onResolve } = props;
  const { domains: readableDomains } = useLoginUser();
  const [domain, setDomain] = useState(series.domain);
  return (
    <>
      <DialogHeader>
        <Icon icon="material-swap_horiz" /> Change Domain
      </DialogHeader>
      <DialogBody>
        <SeriesSummary series={series} />
        <p>
          Changing the domain affects who can access this series and its related
          cases and jobs.
        </p>
        <strong>{series.domain}</strong> →{' '}
        <Select options={domains} value={domain} onChange={setDomain} />
        {!readableDomains.includes(domain) && (
          <Alert variant="warning" className={styles.domainWarning}>
            <Icon icon="material-warning" /> You don&apos;t have Read permission
            for the domain <strong>{domain}</strong>. After this change, you
            will no longer be able to view this series.
          </Alert>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="link" onClick={() => onResolve(null)}>
          Cancel
        </Button>
        <Button
          variant="danger"
          disabled={domain === series.domain}
          onClick={() => onResolve(domain)}
        >
          Change Domain
        </Button>
      </DialogFooter>
    </>
  );
};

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
    width: 'minmax(0, 1.5fr)',
    renderer: PatientInfo
  },
  {
    caption: 'Series Desc',
    className: styles.description,
    width: 'minmax(0, 1fr)',
    renderer: props => {
      const { value } = props;
      return (
        <span className={styles.clamp} title={value.seriesDescription}>
          {value.seriesDescription}
        </span>
      );
    }
  },
  {
    caption: 'Images',
    key: 'images',
    className: styles.images,
    width: 'minmax(5em, max-content)',
    renderer: ImageCount
  },
  {
    caption: 'Series/Import date',
    className: styles.times,
    width: '10em',
    renderer: Times('seriesDate', 'createdAt')
  },
  {
    caption: 'Domain',
    className: styles.domain,
    width: 'clamp(6em, 11%, 10em)',
    renderer: ({ value }) => (
      <span className={styles.clamp} title={value.domain}>
        {value.domain}
      </span>
    )
  }
];

const grid = createResultGrid<SeriesSearchItem>('seriesUid', {
  className: styles.series,
  label: 'Series',
  rowLink: SeriesLink,
  actions: Operation,
  columns
});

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
      {...grid}
      sortOptions={sortOptions}
      refreshable={refreshable}
    >
      {selected.length > 0 && (
        <MyListDropdown resourceType="series" list={list} />
      )}
    </SearchResultsView>
  );
};

export default SeriesSearchResults;
