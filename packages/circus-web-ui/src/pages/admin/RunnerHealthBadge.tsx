import React from 'react';
import type { JobRunners } from '@utrad-ical/circus-api-schema/job-manager';
import Badge from '#components/Badge.tsx';
import Icon from '#components/Icon.tsx';
import styles from './RunnerHealthBadge.module.css';

const statusLabels = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  unhealthy: 'Unhealthy',
  incompatible: 'Incompatible',
  unavailable: 'Unavailable'
};

const RunnerHealthBadge = (props: { status: JobRunners[number]['status'] }) => {
  const { status } = props;
  return (
    <Badge className={styles[status]}>
      <Icon
        icon={
          status === 'healthy' ? 'material-check_circle' : 'material-warning'
        }
      />{' '}
      {statusLabels[status]}
    </Badge>
  );
};

export default RunnerHealthBadge;
