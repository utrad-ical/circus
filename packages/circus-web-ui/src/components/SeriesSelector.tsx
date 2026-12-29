import Panel, { PanelHeader, PanelBody } from '#components/Panel.tsx';
import Button from '#components/Button.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { confirm, modal } from '#components/dialogs.tsx';
import Select from '#components/Select.tsx';
import type { PartialVolumeDescriptor } from '@utrad-ical/circus-rs';
import { describePartialVolumeDescriptor } from '@utrad-ical/circus-rs';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import { produce } from 'immer';
import * as mr from 'multi-integer-range';
import React, { type FC, useMemo, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useLocalList } from '#utils/searchList.ts';
import { seriesQuery } from '../queries.ts';
import {
  matchesInput,
  type CaseCreate,
  type Series
} from '@utrad-ical/circus-api-schema';
import { UidDisplay } from '../pages/search/SearchResultRenderer.tsx';
import PartialVolumeDescriptorEditor from './PartialVolumeDescriptorEditor.tsx';
import styles from './SeriesSelector.module.css';
import TimeDisplay from './TimeDisplay.tsx';

const PartialVolumeRenderer: React.FC<{
  index: number;
  value: PartialVolumeDescriptor | 'auto';
  images: string; // multi-integer-range string (eg '1-20,30')
  onClick: () => void;
}> = props => {
  const { value, images, onClick } = props;
  const applied = value !== 'auto';

  return (
    <Button
      icon="material-edit_square"
      size="xsmall"
      onClick={onClick}
      variant={applied ? 'primary' : 'default'}
    >
      {applied ? describePartialVolumeDescriptor(value!, 3) : 'auto'}
    </Button>
  );
};

const RelevantSeries: React.FC<{
  filter: object;
  inputFilter?: string;
  onSeriesRegister: (seriesUid: string, studyUid: string) => void;
}> = props => {
  const { filter, inputFilter, onSeriesRegister } = props;
  const queryClient = useQueryClient();
  const list = useLocalList<Series>({
    listName: 'relevantSeries',
    endPoint: 'series',
    filter,
    defaultSort: '-seriesDate'
  });

  const RelevantSeriesDataView: React.FC<{ value: Series[] }> = useMemo(
    () => props => {
      const { value } = props;
      const columns: DataGridColumnDefinition<Series>[] = [
        { key: 'modality', caption: 'Modality' },
        { key: 'seriesDescription', caption: 'Series Desc' },
        { key: 'Uid', caption: 'UID', renderer: UidDisplay },
        { key: 'images', caption: 'Images' },
        {
          key: 'seriesDate',
          caption: 'Series Date',
          renderer: ({ value }) => <TimeDisplay value={value.seriesDate} />
        },
        {
          key: 'action',
          caption: '',
          renderer: ({ value }) => (
            <Button
              icon="material-keyboard_arrow_up"
              size="xsmall"
              variant="primary"
              onClick={() => {
                // Shown at once, without loading it again
                queryClient.setQueryData(
                  seriesQuery(value.seriesUid).queryKey,
                  value
                );
                onSeriesRegister(value.seriesUid, value.studyUid);
              }}
            >
              Add
            </Button>
          )
        }
      ];
      if (inputFilter)
        columns.splice(-1, 0, {
          caption: 'Auto range',
          renderer: ({ value }) =>
            matchesInput(inputFilter, value, 'auto') ? (
              <>Matches</>
            ) : (
              <>Does not match</>
            )
        });
      return <DataGrid value={value} columns={columns} />;
    },
    [onSeriesRegister, inputFilter, queryClient]
  );

  return (
    <SearchResultsView
      list={list}
      primaryKey="seriesUid"
      dataView={RelevantSeriesDataView}
    />
  );
};

export type SeriesEntry = CaseCreate['series'][number];

const useSeriesData = (entries: SeriesEntry[]) => {
  const ids = [...new Set(entries.map(entry => entry.seriesUid))];
  const queries = useQueries({
    queries: ids.map(uid => ({ ...seriesQuery(uid), refetchOnMount: false }))
  });
  return Object.fromEntries(ids.map((uid, i) => [uid, queries[i].data]));
};

interface SelectorProps {
  allowedDomains?: string[];
  sameDomain?: boolean;
  firstIndex?: number;
  maxSeries?: number;
  nextFilter?: string;
  value: SeriesEntry[];
  onChange: (value: SeriesEntry[]) => void;
  onRemoving?: (index: number) => Promise<boolean>;
  onPvdEditing?: (index: number) => Promise<boolean>;
  alwaysShowRelevantSeries?: boolean;
  /** Shows the panel closed, to be opened only when needed */
  collapsible?: boolean;
}

export const SeriesSelectorWithData: FC<
  SelectorProps & { seriesData: ReturnType<typeof useSeriesData> }
> = props => {
  const {
    seriesData,
    allowedDomains,
    sameDomain,
    firstIndex = 0,
    maxSeries,
    nextFilter,
    value,
    onChange,
    onRemoving,
    onPvdEditing,
    alwaysShowRelevantSeries,
    collapsible
  } = props;
  const [seriesSearchTarget, setSeriesSearchTarget] = useState<
    'studyUid' | 'patientId'
  >('studyUid');
  const [showRelevantSeries, setShowRelevantSeries] = useState(
    !!alwaysShowRelevantSeries
  );
  const primarySeries = value.length
    ? seriesData[value[0].seriesUid]
    : undefined;
  const atLimit = maxSeries !== undefined && value.length >= maxSeries;
  const showAdditional = showRelevantSeries && !atLimit;

  const relevantFilter = useMemo(() => {
    const filter =
      seriesSearchTarget === 'patientId'
        ? { 'patientInfo.patientId': primarySeries?.patientInfo?.patientId }
        : { studyUid: primarySeries?.studyUid };
    if (sameDomain && primarySeries)
      return { ...filter, domain: primarySeries.domain };
    return allowedDomains
      ? { ...filter, domain: { $in: allowedDomains } }
      : filter;
  }, [primarySeries, seriesSearchTarget, allowedDomains, sameDomain]);

  const handleAddSeriesClick = () => {
    setShowRelevantSeries(s => !s);
  };

  const handlePvdButtonClick = async (index: number) => {
    if (onPvdEditing && !(await onPvdEditing(index))) return;
    const seriesUid = value[index].seriesUid;
    const images = mr.initialize(seriesData[seriesUid]!.images);
    const result = (await modal(
      (props: any) => (
        <PartialVolumeDescriptorEditor
          initialValue={
            typeof value[index].partialVolumeDescriptor === 'object'
              ? value[index].partialVolumeDescriptor
              : { start: mr.min(images), end: mr.max(images), delta: 1 }
          }
          images={images}
          {...props}
        />
      ),
      {}
    )) as { descriptor: PartialVolumeDescriptor | null } | null;
    if (!result) return; // dialog cancelled

    onChange(
      produce(value, value => {
        value[index].partialVolumeDescriptor = result.descriptor || 'auto';
      })
    );
  };

  const handleSeriesRegister = async (seriesUid: string, studyUid: string) => {
    if (value.some(s => s.seriesUid === seriesUid)) {
      if (primarySeries!.studyUid !== studyUid) {
        if (!(await confirm('Add the same series with a different Study UID?')))
          return;
      }
      if (!(await confirm('Add the same series?'))) return;
    } else if (primarySeries!.studyUid !== studyUid) {
      if (!(await confirm('Add the series with a different Study UID?')))
        return;
    }
    const newEntry: SeriesEntry = {
      seriesUid,
      partialVolumeDescriptor: 'auto'
    };
    onChange([...value, newEntry]);
  };

  const handleSeriesRemove = async (index: number) => {
    if (value.length <= 1) return;
    if (onRemoving && !(await onRemoving(index))) return;
    onChange(
      produce(value, value => {
        value.splice(index, 1);
      })
    );
  };

  const columns: DataGridColumnDefinition<SeriesEntry>[] = [
    {
      key: 'volumeId',
      caption: '#',
      renderer: ({ index }) => <>{index + firstIndex}</>
    },
    {
      key: 'modality',
      caption: 'Modality',
      renderer: ({ value }) => (
        <>{seriesData[value.seriesUid]?.modality ?? <LoadingIndicator />}</>
      )
    },
    {
      key: 'seriesDescription',
      caption: 'Series Desc',
      renderer: ({ value }) => (
        <>
          {seriesData[value.seriesUid]?.seriesDescription ?? (
            <LoadingIndicator />
          )}
        </>
      )
    },
    {
      key: 'seriesUid',
      caption: 'Series UID',
      renderer: ({ value }) => (
        <span className={styles.seriesUid}>{value.seriesUid}</span>
      )
    },
    {
      key: 'seriesDate',
      caption: 'Series Date',
      renderer: ({ value }) =>
        seriesData[value.seriesUid] ? (
          <TimeDisplay value={seriesData[value.seriesUid]!.seriesDate} />
        ) : (
          <LoadingIndicator />
        )
    },
    {
      key: 'images',
      caption: 'Images',
      renderer: ({ value }) => (
        <>{seriesData[value.seriesUid]?.images ?? <LoadingIndicator />}</>
      )
    },
    {
      key: 'pvd',
      caption: 'Range',
      renderer: ({ value, index }) =>
        seriesData[value.seriesUid] ? (
          <PartialVolumeRenderer
            value={value.partialVolumeDescriptor}
            images={seriesData[value.seriesUid]!.images}
            index={index}
            onClick={() => handlePvdButtonClick(index)}
          />
        ) : null
    },
    {
      className: 'delete',
      renderer: ({ value, index }) => (
        <Button
          size="xsmall"
          icon="material-close"
          onClick={() => handleSeriesRemove(index)}
        />
      )
    }
  ];

  return (
    <Panel collapsible={collapsible}>
      <PanelHeader>Series{collapsible && ` (${value.length})`}</PanelHeader>
      <PanelBody>
        <DataGrid columns={columns} value={value} />
        <div className={styles.selectAdditionalSeries}>
          {!alwaysShowRelevantSeries && (
            <Button
              icon={
                showAdditional ? 'material-keyboard_arrow_up' : 'material-add'
              }
              size="small"
              disabled={atLimit}
              onClick={handleAddSeriesClick}
            >
              {showAdditional ? 'Close' : 'Add Series'}
            </Button>
          )}
          {showAdditional && (
            <>
              <span>Showing series from</span>
              <Select
                options={{
                  studyUid: 'the same study',
                  patientId: 'the same patient'
                }}
                value={seriesSearchTarget}
                onChange={key => {
                  setSeriesSearchTarget(key);
                }}
              />
            </>
          )}
        </div>
        {showAdditional &&
          primarySeries &&
          (seriesSearchTarget === 'studyUid' || primarySeries.patientInfo ? (
            <RelevantSeries
              filter={relevantFilter}
              inputFilter={nextFilter}
              onSeriesRegister={handleSeriesRegister}
            />
          ) : (
            <span className={styles.warningMessage}>
              You don&rsquo;t have permission to access personal information.
            </span>
          ))}
      </PanelBody>
    </Panel>
  );
};

export { useSeriesData };

export default function SeriesSelector(props: SelectorProps) {
  const seriesData = useSeriesData(props.value);
  return <SeriesSelectorWithData {...props} seriesData={seriesData} />;
}
