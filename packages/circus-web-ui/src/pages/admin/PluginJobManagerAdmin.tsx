import type { PluginJobManager } from '@utrad-ical/circus-api-schema';
import Panel, {
  PanelHeader,
  PanelBody,
  PanelFooter
} from '#components/Panel.tsx';
import Button from '#components/Button.tsx';
import React, { useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '#utils/api.ts';
import AdminContainer from './AdminContainer.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { pluginJobManagerQuery } from '../../queries.ts';

const PluginJobManagerAdmin: React.FC<{}> = props => {
  const queryClient = useQueryClient();
  const {
    data: { status },
    isFetching
  } = useSuspenseQuery(pluginJobManagerQuery());
  const [switching, setSwitching] = useState(false);
  const busy = switching || isFetching;
  const refresh = () => queryClient.invalidateQueries(pluginJobManagerQuery());

  const postSwitch = async (mode: PluginJobManager['status']) => {
    setSwitching(true);
    try {
      await api<unknown, PluginJobManager>('admin/plugin-job-manager/switch', {
        method: 'put',
        data: { status: mode }
      });
      await refresh();
    } finally {
      setSwitching(false);
    }
  };

  const handleStartClick = () => postSwitch('running');

  const handleStopClick = () => postSwitch('stopped');

  return (
    <AdminContainer title="Plugin Job Manager" icon="material-grid_view">
      <Panel variant="primary">
        <PanelHeader>Status</PanelHeader>
        <PanelBody>{busy ? <LoadingIndicator /> : status}</PanelBody>
        <PanelFooter>
          <Button
            icon="material-play_arrow"
            size="large"
            variant="primary"
            onClick={handleStartClick}
          >
            Start
          </Button>
          &ensp;
          <Button
            icon="material-stop"
            size="large"
            variant="danger"
            onClick={handleStopClick}
          >
            Stop
          </Button>
          &ensp;
          <Button
            icon="material-autorenew"
            size="large"
            variant="link"
            onClick={refresh}
          >
            Refresh Status
          </Button>
        </PanelFooter>
      </Panel>
    </AdminContainer>
  );
};

export default PluginJobManagerAdmin;
