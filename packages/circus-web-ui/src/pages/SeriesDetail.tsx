import { ApiHttpError } from '#utils/apiHttpError.ts';
import type { Series } from '@utrad-ical/circus-api-schema';
import classnames from 'classnames';
import table from '#components/table.module.css';
import Alert from '#components/Alert.tsx';
import Panel, { PanelHeader, PanelBody } from '#components/Panel.tsx';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '#utils/api.ts';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import ImageViewer from '#components/ImageViewer.tsx';
import * as rs from '@utrad-ical/circus-rs';
import { toolFactory } from '@utrad-ical/circus-rs';
import useLoadData from '#utils/useLoadData.ts';
import styles from './SeriesDetail.module.css';
import { Link, useParams } from '@tanstack/react-router';
import type { SeriesEntryWithHints } from '@utrad-ical/circus-ui-kit';
import { useVolumeLoaders } from '@utrad-ical/circus-ui-kit';

const SeriesDetail: React.FC<{}> = props => {
  const { uid: seriesUid } = useParams({ from: '/app/series/$uid' });
  const [composition, setComposition] = useState<rs.Composition | null>(null);
  const pagerTool = useMemo(() => toolFactory('pager'), []);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const resource = `series/${seriesUid}`;
      return await api<Series>(resource, { handleErrors: true }, signal);
    },
    [seriesUid]
  );
  const [seriesData] = useLoadData(load);

  const [seriesEntries, setSeriesEntries] = useState<SeriesEntryWithHints[]>(
    []
  );
  const [volumeLoader] = useVolumeLoaders(seriesEntries) ?? [null];
  const [volumeError, setVolumeError] = useState<string>();

  useEffect(() => {
    const { seriesUid, images } =
      seriesData instanceof Error ? {} : (seriesData ?? {});
    if (seriesUid && images) {
      const [start, end] = images.split('-').map((i: string) => Number(i)) as [
        number,
        number
      ];
      setSeriesEntries([
        {
          seriesUid,
          partialVolumeDescriptor: { start, end: end ?? start, delta: 1 },
          estimateWindowType: 'center'
        }
      ]);
    } else {
      setSeriesEntries([]);
    }
  }, [seriesData]);

  useEffect(() => {
    if (!volumeLoader) return;

    const abortController = new AbortController();

    let composition: rs.Composition | undefined = undefined;
    setVolumeError(undefined);
    (async () => {
      const { mode } = await volumeLoader.loadMeta();
      if (abortController.signal.aborted) return;

      const src =
        mode === '2d'
          ? new rs.TwoDimensionalImageSource({
              volumeLoader,
              maxCacheSize: 10
            })
          : new rs.WebGlRawVolumeMprImageSource({ volumeLoader });

      composition = new rs.Composition(src);
      setComposition(composition);
      await volumeLoader.loadVolume();
    })().catch(err => {
      // The message from the image server can be shown to the user
      if (!abortController.signal.aborted) setVolumeError(err.message);
    });

    return () => {
      abortController.abort();
      if (composition) composition.dispose();
    };
  }, [volumeLoader]);

  if (!seriesData) return <LoadingIndicator />;

  if (seriesData instanceof Error) {
    const message =
      seriesData instanceof ApiHttpError && seriesData.response.status === 403
        ? `You do not have access to series ${seriesUid}.`
        : seriesData.message;
    return (
      <div>
        <h1>
          <Icon icon="circus-series" /> Series Detail
        </h1>
        <Alert variant="danger">{message}</Alert>
      </div>
    );
  }

  const keys = [
    'modality',
    'bodyPart',
    'width',
    'height',
    'images',
    'manufacturer',
    'modelName',
    'seriesDate',
    'updateTime',
    'domain',
    'seriesUid',
    'studyUid'
  ];
  return (
    <div>
      <h1>
        <Icon icon="circus-series" /> Series Detail
      </h1>
      <div className={styles.columns}>
        <div>
          <ImageViewer
            className={styles.viewer}
            id="series-detail"
            composition={composition ?? undefined}
            tool={pagerTool}
          />
          {volumeError && (
            <Alert variant="danger" className={styles.viewerError}>
              {volumeError}
            </Alert>
          )}
        </div>
        <div>
          <div className={styles.menu}>
            <Link to="/new-case/$seriesUid" params={{ seriesUid }}>
              <Button icon="circus-case" variant="primary">
                New Case
              </Button>
            </Link>
            &ensp;
            <Link to="/new-job/$seriesUid" params={{ seriesUid }}>
              <Button icon="circus-job" variant="primary">
                New Job
              </Button>
            </Link>
          </div>
          {typeof seriesData.patientInfo === 'object' ? (
            <Table
              data={seriesData.patientInfo}
              title="Patient Info"
              defaultExpanded
            />
          ) : (
            <Panel>
              <PanelHeader>Patient Info</PanelHeader>
              <PanelBody>Personal information is masked.</PanelBody>
            </Panel>
          )}
          <Table
            data={seriesData}
            keys={keys}
            title="Series Detail"
            defaultExpanded
          />
          <Table data={seriesData.parameters} title="Parameters" />
        </div>
      </div>
    </div>
  );
};

export default SeriesDetail;

const print = (data: any) => {
  if (typeof data === 'object') return JSON.stringify(data);
  return data;
};

const Table: React.FC<{
  data: { [key: string]: any };
  title: string;
  defaultExpanded?: boolean;
  keys?: string[];
}> = props => {
  const keys = Array.isArray(props.keys) ? props.keys : Object.keys(props.data);
  return (
    <Panel collapsible defaultExpanded={props.defaultExpanded}>
      <PanelHeader>{props.title}</PanelHeader>
      <table className={classnames(table.table, table.condensed)}>
        <tbody>
          {keys.map(k => {
            return (
              <tr key={k}>
                <th>{k}</th>
                <td style={{ wordBreak: 'break-all' }}>
                  {print(props.data[k])}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
};
