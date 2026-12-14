import React from 'react';
import AdminContainer from './AdminContainer.tsx';
import { JobQueue } from '../search/PluginJobQueueSearch.tsx';

const PluginJobQueueAdmin = () => (
  <AdminContainer title="Plugin Job Queue" icon="material-pending_actions">
    <JobQueue admin />
  </AdminContainer>
);

export default PluginJobQueueAdmin;
