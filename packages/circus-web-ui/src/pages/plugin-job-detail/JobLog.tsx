import React, { memo, useEffect, useState } from 'react';
import type { JobLogEntry } from '@utrad-ical/circus-api-schema/job-manager';
import { api } from '#utils/api.ts';
import useLogScroll from '#utils/useLogScroll.ts';
import styles from './JobLog.module.css';

const LogBatch = memo(({ entries }: { entries: JobLogEntry[] }) => (
  <>
    {entries.map((entry, index) => {
      const { type, timestamp, message } = entry;
      return (
        <span key={index} className={styles.line} data-source={type}>
          <time title={timestamp}>
            {new Date(timestamp).toLocaleTimeString('en-GB')}
          </time>
          <span>{type}</span>
          <span>
            {message?.replace(/\r?\n$/, '') ??
              ('exitCode' in entry && entry.exitCode !== null
                ? 'Exit code ' + entry.exitCode
                : '')}
          </span>
        </span>
      );
    })}
  </>
));

export default function JobLog({
  jobId,
  live = false
}: {
  jobId: string;
  live?: boolean;
}) {
  const [batches, setBatches] = useState<JobLogEntry[][]>([]);
  const [legacy, setLegacy] = useState('');
  const [state, setState] = useState<
    'connecting' | 'open' | 'reconnecting' | 'complete' | 'failed'
  >('connecting');
  const scroll = useLogScroll<HTMLPreElement>(batches, live);

  useEffect(() => {
    const source = new EventSource(
      api.getBaseUrl() + 'plugin-jobs/' + encodeURIComponent(jobId) + '/log'
    );
    const fail = () => {
      source.close();
      setState('failed');
    };
    source.onopen = () => setState('open');
    source.onmessage = event => {
      try {
        const entries = event.data
          .split('\n')
          .map((line: string) => JSON.parse(line) as JobLogEntry);
        setBatches(previous => [...previous, entries]);
      } catch {
        fail();
      }
    };
    source.addEventListener('legacy', event =>
      setLegacy(JSON.parse(event.data))
    );
    source.addEventListener('finish', () => {
      source.close();
      setState('complete');
    });
    source.addEventListener('failure', fail);
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) fail();
      else setState('reconnecting');
    };
    return () => source.close();
  }, [jobId]);

  return (
    <section className={styles.log} aria-label="Job log">
      <div className={styles.toolbar}>
        <strong>Job log</strong>
        {state === 'reconnecting' && <span>Reconnecting…</span>}
        {state === 'failed' && (
          <span role="alert">Could not load the log.</span>
        )}
      </div>
      <pre className={styles.output} tabIndex={0} {...scroll}>
        {!batches.length &&
          !legacy &&
          state !== 'failed' &&
          (state === 'complete'
            ? 'No log available.'
            : live
              ? 'Waiting for output…'
              : 'Loading…')}
        {legacy}
        {batches.map((entries, index) => (
          <LogBatch key={index} entries={entries} />
        ))}
      </pre>
    </section>
  );
}
