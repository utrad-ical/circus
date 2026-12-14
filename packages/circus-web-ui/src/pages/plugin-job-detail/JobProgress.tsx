import React from 'react';
import type { PluginJob } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import CopyToClipboardButton from '#components/CopyToClipboardButton.tsx';
import PluginDisplay from '#components/PluginDisplay.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import { useSuspenseQuery } from '@tanstack/react-query';
import { pluginQuery } from '../../queries.ts';
import { JobActions, JobPriority, jobStage } from '../JobControls.tsx';
import JobLog from './JobLog.tsx';
import styles from './PluginJobDetail.module.css';

export default function JobProgress({ job }: { job: PluginJob }) {
  const { data: plugin } = useSuspenseQuery(pluginQuery(job.pluginId));
  const live = job.status === 'processing';
  return (
    <div className={styles.progress}>
      <h1>
        <PluginDisplay plugin={plugin} pluginId={job.pluginId} />
      </h1>
      <div className={styles.stage}>
        <strong>{jobStage(job)}</strong>
        <JobActions job={job} />
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Job ID</dt>
          <dd>
            {job.jobId}{' '}
            <CopyToClipboardButton string={job.jobId} size="xsmall" />
          </dd>
        </div>
        <div>
          <dt>Registered</dt>
          <dd>
            <TimeDisplay value={job.createdAt} />
          </dd>
        </div>
        <div>
          <dt>Runner</dt>
          <dd>{job.execution?.runnerId ?? '–'}</dd>
        </div>
        <div>
          <dt>Priority</dt>
          <dd>
            <JobPriority job={job} />
          </dd>
        </div>
      </dl>
      {live && job.execution?.unreachableSince && (
        <Alert variant="warning">
          The runner has been unreachable since{' '}
          <TimeDisplay value={job.execution.unreachableSince} />. CAD may still
          be running.
        </Alert>
      )}
      {job.errorMessage && <Alert variant="danger">{job.errorMessage}</Alert>}
      {job.status !== 'in_queue' && (
        <JobLog key={job.jobId} jobId={job.jobId} live={live} />
      )}
    </div>
  );
}
