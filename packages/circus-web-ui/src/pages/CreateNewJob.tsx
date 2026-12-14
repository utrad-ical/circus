import type {
  PluginJobCreate,
  PluginJobCreated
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
import type { SeriesEntry } from '#components/SeriesSelector.tsx';
import SeriesSelector from '#components/SeriesSelector.tsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { api } from '#utils/api.ts';
import useLocalPreference from '#utils/useLocalPreference.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import useShowMessage from '#utils/useShowMessage.ts';

const CreateNewJob: React.FC<{}> = props => {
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
    if (!selectedPlugin) return;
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

  const canCreate = selectedPlugin && selectedSeries.length > 0;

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
      <SeriesSelector value={selectedSeries} onChange={setSelectedSeries} />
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
      <div className={u.textRight}>
        {user.globalPrivileges.includes('downloadVolume') && (
          <>
            <Button
              disabled={!canCreate}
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
