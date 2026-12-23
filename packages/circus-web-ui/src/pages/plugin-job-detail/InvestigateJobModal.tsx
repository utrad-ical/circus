import classnames from 'classnames';
import table from '#components/table.module.css';
import Button from '#components/Button.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { describePartialVolumeDescriptor } from '@utrad-ical/circus-rs';
import { useCsResults } from '@utrad-ical/circus-ui-kit';
import Icon from '#components/Icon.tsx';
import { DialogBody, DialogHeader } from '#components/Dialog.tsx';
import Tabs, { Tab } from '#components/Tabs.tsx';
import type { PluginJob, Series } from '@utrad-ical/circus-api-schema';
import SeriesInfoPopover from '#components/SeriesInfoPopover.tsx';
import type { SeriesEntry } from '#components/SeriesSelector.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import UserDisplay from '#components/UserDisplay.tsx';
import React, { useEffect, useState } from 'react';
import JobLog from './JobLog.tsx';
import styles from './InvestigateJobModal.module.css';

const InvestigateJobModal: React.FC<{
  seriesData: Record<string, Series>;
  autoRun?: PluginJob['autoRun'];
}> = React.memo(props => {
  const { seriesData, autoRun } = props;
  const { job, loadAttachment } = useCsResults();
  const { results, series, feedbacks } = job;

  const [attachments, setAttachments] = useState<string[]>();
  useEffect(() => {
    loadAttachment.list().then(setAttachments);
  }, [loadAttachment]);

  return (
    <>
      <DialogHeader>
        <Icon icon="material-search" /> Investigate Job
      </DialogHeader>
      <DialogBody>
        <Tabs defaultActiveKey={1}>
          <Tab eventKey={1} title="Overview">
            <table className={classnames(table.table, table.hover)}>
              <tbody>
                <tr>
                  <th>Job Status</th>
                  <td>{job.status}</td>
                </tr>
                <tr>
                  <th>Job registered at</th>
                  <td>
                    <TimeDisplay value={job.createdAt} />
                  </td>
                </tr>
                <tr>
                  <th>Started at</th>
                  <td>
                    <TimeDisplay value={job.startedAt} />
                  </td>
                </tr>
                <tr>
                  <th>Finished at</th>
                  <td>
                    <TimeDisplay value={job.finishedAt} />
                  </td>
                </tr>
                <tr>
                  <th>Started by</th>
                  <td>
                    <UserDisplay userEmail={job.userEmail} autoRun={autoRun} />
                    {autoRun && ' (attempt ' + autoRun.attempt + ')'}
                  </td>
                </tr>
              </tbody>
            </table>
            <SeriesEntries value={series} seriesData={seriesData} />
          </Tab>
          <Tab eventKey={2} title="Raw Results">
            <pre>{JSON.stringify(results, null, '  ')}</pre>
          </Tab>
          <Tab eventKey={3} title="Files">
            {Array.isArray(attachments) ? (
              <>
                <table className={classnames(table.table, table.hover)}>
                  <tbody>
                    {attachments.map((f, i) => (
                      <tr key={i}>
                        <td>{f}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>{attachments.length} files in results directory.</p>
              </>
            ) : (
              <LoadingIndicator />
            )}
          </Tab>
          <Tab eventKey={4} title="Log">
            <JobLog key={job.jobId} jobId={job.jobId} />
          </Tab>
          <Tab eventKey={5} title="Feedback">
            <table className={classnames(table.table, table.hover)}>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Entered by</th>
                  <th>Entered at</th>
                  <th>Content</th>
                </tr>
              </thead>
              <tbody>
                {feedbacks.map((fb, i) => (
                  <tr key={i}>
                    <td>{fb.isConsensual ? 'Consensual' : 'Personal'}</td>
                    <td>
                      <UserDisplay userEmail={fb.userEmail} />
                    </td>
                    <td>
                      <TimeDisplay value={fb.createdAt} />
                    </td>
                    <td>
                      <FeedbackContent value={fb.data} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tab>
        </Tabs>
      </DialogBody>
    </>
  );
});

const formatImages = (pvd: SeriesEntry['partialVolumeDescriptor']) => {
  if (pvd === 'auto') return 'auto';
  if (pvd.delta === 1 && pvd.end > pvd.start) return `${pvd.start}–${pvd.end}`;
  return describePartialVolumeDescriptor(pvd);
};

const SeriesEntries: React.FC<{
  value: SeriesEntry[];
  seriesData: Record<string, Series>;
}> = props => {
  const { value, seriesData } = props;
  return (
    <table
      className={classnames(
        table.table,
        table.hover,
        table.middle,
        styles.seriesEntries
      )}
    >
      <thead>
        <tr>
          <th>Series</th>
          <th>Series Date</th>
          <th>Modality</th>
          <th className={styles.description}>Series Description</th>
          <th>Images</th>
          <th aria-label="Series information" />
        </tr>
      </thead>
      <tbody>
        {value.map(({ seriesUid, partialVolumeDescriptor: pvd }, i) => {
          const series = seriesData[seriesUid];
          return (
            <tr key={i}>
              <td>#{i}</td>
              <td>
                <TimeDisplay value={series.seriesDate} invalidLabel="—" />
              </td>
              <td>{series.modality}</td>
              <td className={styles.description}>
                {series.seriesDescription || '—'}
              </td>
              <td>{formatImages(pvd)}</td>
              <td>
                <SeriesInfoPopover series={series} pvd={pvd} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

const FeedbackContent: React.FC<{ value: any }> = props => {
  const { value } = props;
  const [show, setShow] = useState(false);
  if (!show)
    return (
      <Button
        size="xsmall"
        variant="primary"
        icon="material-chevron_right"
        onClick={() => setShow(true)}
      >
        Show
      </Button>
    );
  return <>{JSON.stringify(value)}</>;
};

export default InvestigateJobModal;
