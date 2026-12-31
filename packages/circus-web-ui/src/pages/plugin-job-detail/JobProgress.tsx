import MyListStar from '#components/MyListStar.tsx';
import classnames from 'classnames';
import React from 'react';
import type { PluginJob } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import CopyToClipboardButton from '#components/CopyToClipboardButton.tsx';
import PluginDisplay from '#components/PluginDisplay.tsx';
import table from '#components/table.module.css';
import TimeDisplay from '#components/TimeDisplay.tsx';
import { useSuspenseQuery } from '@tanstack/react-query';
import { pluginQuery } from '../../queries.ts';
import { jobStage } from '@utrad-ical/circus-api-schema';
import { JobActions, JobPriority } from '../JobControls.tsx';
import statusStyles from '../search/Status.module.css';
import JobLog from './JobLog.tsx';
import styles from './PluginJobDetail.module.css';

export default function JobProgress({ job }: { job: PluginJob }) {
  const { data: plugin } = useSuspenseQuery(pluginQuery(job.pluginId));
  const live = job.status === 'processing';
  return (
    <div>
      <header className={styles.stage}>
        <h1>
          <PluginDisplay plugin={plugin} pluginId={job.pluginId} />
        </h1>
        <MyListStar resourceType="pluginJobs" resourceId={job.jobId} />
        <strong className={live ? statusStyles.processing : undefined}>
          {jobStage(job)}
        </strong>
        <JobActions job={job} />
      </header>
      <table className={classnames(table.table, table.condensed, styles.facts)}>
        <tbody>
          <tr>
            <th scope="row">Job ID</th>
            <td>
              {job.jobId}{' '}
              <CopyToClipboardButton string={job.jobId} size="xsmall" />
            </td>
          </tr>
          <tr>
            <th scope="row">Registered</th>
            <td>
              <TimeDisplay value={job.createdAt} />
            </td>
          </tr>
          {job.autoRun && (
            <tr>
              <th scope="row">Auto Run</th>
              <td>
                {job.autoRun.ruleName} (attempt {job.autoRun.attempt})
              </td>
            </tr>
          )}
          <tr>
            <th scope="row">Runner</th>
            <td>{job.execution?.runnerId ?? '–'}</td>
          </tr>
          <tr>
            <th scope="row">Priority</th>
            <td>
              <JobPriority job={job} />
            </td>
          </tr>
        </tbody>
      </table>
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
