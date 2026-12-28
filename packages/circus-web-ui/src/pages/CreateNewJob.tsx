import {
  imageCounts,
  inputFilterAt,
  matchesInput,
  seriesCountError,
  type PluginJobCreate,
  type PluginJobCreated
} from '@utrad-ical/circus-api-schema';
import { PriorityPicker } from './JobControls.tsx';
import u from '#components/utilities.module.css';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { confirm } from '#components/dialogs.tsx';
import Select from '#components/Select.tsx';
import CsVolumeDownloadModal from '#components/CsVolumeDownloadModal.tsx';
import Dialog from '#components/Dialog.tsx';
import PluginDisplay from '#components/PluginDisplay.tsx';
import {
  type SeriesEntry,
  SeriesSelectorWithData,
  useSeriesData
} from '#components/SeriesSelector.tsx';
import { useQuery } from '@tanstack/react-query';
import { pluginQuery } from '../queries.ts';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { api } from '#utils/api.ts';
import useLocalPreference from '#utils/useLocalPreference.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import styles from './CreateNewJob.module.css';

const CreateNewJob = () => {
  const [priority, setPriority] = useState(0);
  const [selectedPlugin, setSelectedPlugin] = useState<string | null>(null);
  const [defaultPlugin, setDefaultPlugin] = useLocalPreference(
    'defaultPlugin',
    ''
  );
  const [showVolumeDownloadModal, setShowVolumeDownloadModal] = useState(false);
  const user = useLoginUser();
  const accessiblePlugins = useMemo(
    () =>
      user.accessiblePlugins.filter(
        p => p.roles.includes('executePlugin') && p.roles.includes('readPlugin')
      ),
    [user]
  );

  const showMessage = useShowMessage();
  const { seriesUid } = useParams({ from: '/app/new-job/$seriesUid' });
  const [selectedSeries, setSelectedSeries] = useState<SeriesEntry[]>(() => [
    { seriesUid, partialVolumeDescriptor: 'auto' }
  ]);

  const seriesData = useSeriesData(selectedSeries);
  const pluginInfo = useQuery({
    ...pluginQuery(selectedPlugin ?? ''),
    enabled: !!selectedPlugin,
    staleTime: 0
  });
  const inputs = pluginInfo.data?.inputs;
  const countError = seriesCountError(inputs, selectedSeries.length);
  const checks = selectedSeries.map((entry, index) => {
    const series = seriesData[entry.seriesUid];
    const filter = inputFilterAt(inputs, index);
    const selection = entry.partialVolumeDescriptor;
    return {
      filter,
      canDownload:
        !!series && user.downloadVolumeDomains.includes(series.domain),
      counts: series && imageCounts(series.images, selection),
      matches: !!series && (!filter || matchesInput(filter, series, selection))
    };
  });
  const nextFilter = inputFilterAt(inputs, selectedSeries.length);
  const showNextFilter =
    nextFilter &&
    Array.isArray(inputs?.filters) &&
    selectedSeries.length < (inputs.maxSeries ?? Infinity);
  const showRequirements =
    inputs &&
    (inputs.minSeries ||
      inputs.maxSeries ||
      showNextFilter ||
      checks.some(c => c.filter));
  const canCreate =
    selectedPlugin &&
    pluginInfo.isSuccess &&
    !pluginInfo.isFetching &&
    !countError &&
    checks.every(c => c.matches);

  // Pre-select previously-used plug-in
  useEffect(() => {
    if (
      accessiblePlugins &&
      !selectedPlugin &&
      defaultPlugin &&
      accessiblePlugins.find(p => p.pluginId === defaultPlugin)
    ) {
      setSelectedPlugin(defaultPlugin);
    }
  }, [defaultPlugin, accessiblePlugins, selectedPlugin]);

  const handleCreate = async () => {
    if (!canCreate || !selectedPlugin) return;
    const pluginId = selectedPlugin;
    const callApi = async (force = false) => {
      return await api<PluginJobCreated, PluginJobCreate>('plugin-jobs', {
        method: 'post',
        data: {
          pluginId,
          series: selectedSeries,
          priority,
          ...(force ? { force: true } : {})
        },
        handleErrors: [400, 422]
      });
    };

    let job: PluginJobCreated;
    try {
      try {
        job = await callApi(false);
      } catch (err: any) {
        if (/duplicate job/i.test(err?.response?.data?.error)) {
          const res = await confirm(
            'There is a duplicate job similar to this one. ' +
              'Do you want to register this job anyway?'
          );
          if (res) job = await callApi(true);
          else return;
        } else throw err;
      }
    } catch (err: any) {
      showMessage(
        err.response?.data?.error ?? 'Could not register the job.',
        'danger'
      );
      return;
    }
    setDefaultPlugin(selectedPlugin);
    showMessage(
      <>
        Job registered.{' '}
        <Link to="/plugin-job/$jobId" params={{ jobId: job.jobId }}>
          View job
        </Link>
      </>
    );
  };

  const handleVolumeDownload = async () => {
    setShowVolumeDownloadModal(true);
  };

  if (!Array.isArray(accessiblePlugins)) {
    return <LoadingIndicator />;
  }

  if (!accessiblePlugins.length) {
    return <Alert variant="danger">There is no plug-in installed.</Alert>;
  }

  const pluginOptions: { [pluginId: string]: any } = {};
  accessiblePlugins.forEach(plugin => {
    pluginOptions[plugin.pluginId] = {
      caption: (
        <PluginDisplay plugin={plugin.plugin} pluginId={plugin.pluginId} />
      )
    };
  });

  return (
    <div>
      <h1>
        <Icon icon="circus-b-calc" />
        New Job
      </h1>
      <SeriesSelectorWithData
        value={selectedSeries}
        onChange={setSelectedSeries}
        firstIndex={1}
        seriesData={seriesData}
        maxSeries={inputs?.maxSeries}
        nextFilter={nextFilter}
      />
      <div>
        Plug-in:&ensp;
        <Select
          options={pluginOptions}
          value={selectedPlugin!}
          onChange={setSelectedPlugin}
        />
        &emsp; Priority:&ensp;
        <PriorityPicker value={priority} onChange={setPriority} />
      </div>
      {pluginInfo.isError && (
        <Alert variant="danger">Could not load the plug-in requirements.</Alert>
      )}
      {showRequirements && (
        <Alert
          className={styles.requirements}
          variant={
            countError || checks.some(c => c.counts && !c.matches)
              ? 'warning'
              : 'info'
          }
        >
          <strong>Input requirements</strong>
          {countError ? (
            <div>{countError}</div>
          ) : (
            <>
              {inputs.minSeries !== undefined && (
                <div>Minimum series: {inputs.minSeries}</div>
              )}
              {inputs.maxSeries !== undefined && (
                <div>Maximum series: {inputs.maxSeries}</div>
              )}
            </>
          )}
          {checks.map(
            ({ filter, counts, matches }, i) =>
              filter && (
                <div key={i}>
                  Series {i + 1} ·{' '}
                  {counts
                    ? matches
                      ? 'Matches'
                      : 'Does not match'
                    : 'Checking…'}{' '}
                  <code>{filter}</code>
                  {counts && (
                    <>
                      {' '}
                      ({counts.inputImageCount} of {counts.imageCount} images
                      selected)
                    </>
                  )}
                </div>
              )
          )}
          {showNextFilter && (
            <div>
              Next series · <code>{nextFilter}</code>
            </div>
          )}
        </Alert>
      )}
      <div className={u.textRight}>
        {user.downloadVolumeDomains.length > 0 && (
          <>
            <Button
              disabled={
                !selectedPlugin ||
                !selectedSeries.length ||
                !checks.every(c => c.canDownload)
              }
              icon="material-arrow_circle_down"
              onClick={handleVolumeDownload}
            >
              Download volume
            </Button>
            &ensp;
          </>
        )}
        <Button
          disabled={!canCreate}
          icon="circus-b-calc"
          variant="primary"
          onClick={handleCreate}
        >
          Register Job
        </Button>
      </div>
      <Dialog open={showVolumeDownloadModal} dismissable={false} size="large">
        <CsVolumeDownloadModal
          series={selectedSeries}
          onClose={() => setShowVolumeDownloadModal(false)}
        />
      </Dialog>
    </div>
  );
};

export default CreateNewJob;
