import React, { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JobRunners } from '@utrad-ical/circus-api-schema/job-manager';
import type { Plugin } from '@utrad-ical/circus-api-schema';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Icon from '#components/Icon.tsx';
import Button from '#components/Button.tsx';
import AdminContainer from './AdminContainer.tsx';
import { allPluginsQuery, jobRunnersQuery } from '../../queries.ts';
import styles from './JobRunnersAdmin.module.css';

const previewLimit = 6;

const Runner = (props: {
  runner: JobRunners[number];
  registered: Map<string, Plugin>;
}) => {
  const { runner, registered } = props;
  const {
    id,
    endpoint,
    status,
    plugins,
    slotJobIds,
    maxConcurrency,
    checkedAt,
    version,
    error
  } = runner;
  const reserved = slotJobIds.length;
  const healthy = status === 'healthy';
  const [expanded, setExpanded] = useState(false);
  const available = plugins.filter(p => !registered.has(p.pluginId)).length;
  const shown = expanded ? plugins : plugins.slice(0, previewLimit);
  return (
    <section className={styles.runner}>
      <header>
        <div className={styles.identity}>
          <span className={styles.server}>
            <Icon icon="material-dns" size="xl" />
          </span>
          <div>
            <h2>{id}</h2>
            <span className={styles.endpoint}>{endpoint}</span>
          </div>
        </div>
        <div>
          <span className={styles.health} data-status={status}>
            <Icon
              icon={healthy ? 'material-check_circle' : 'material-warning'}
            />
            {status === 'healthy'
              ? 'Healthy'
              : status === 'incompatible'
                ? 'Incompatible'
                : 'Unavailable'}
          </span>
          <div className={styles.check}>
            {version && <>v{version} · </>}
            {checkedAt ? (
              <>Checked {new Date(checkedAt).toLocaleTimeString('en-GB')}</>
            ) : (
              'Awaiting health check'
            )}
          </div>
          {error && <div className={styles.error}>{error}</div>}
        </div>
        <div className={styles.capacity}>
          <div>
            <span>Slots in use</span>
            <strong>
              {reserved} / {maxConcurrency}
            </strong>
          </div>
          <div
            className={styles.track}
            role="meter"
            aria-label="Slots in use"
            aria-valuemin={0}
            aria-valuemax={maxConcurrency}
            aria-valuenow={reserved}
          >
            <div
              className={styles.fill}
              data-active={healthy && reserved > 0}
              style={{
                width: Math.min(100, (reserved / maxConcurrency) * 100) + '%'
              }}
            />
          </div>
        </div>
      </header>
      <div className={styles.catalog}>
        {reserved > 0 && (
          <div className={styles.jobs}>
            <strong>Job IDs</strong>
            {slotJobIds.map(jobId => (
              <code key={jobId}>{jobId}</code>
            ))}
          </div>
        )}
        <div className={styles.caption}>
          <strong>
            {healthy ? 'CAD Plug-ins' : 'Last known CAD plug-ins'} (
            {plugins.length})
          </strong>
          {healthy && available > 0 && (
            <Link to="/admin/plugins">
              {available} available to register{' '}
              <Icon icon="material-chevron_right" />
            </Link>
          )}
        </div>
        {!!shown.length && (
          <ul>
            {shown.map(p => {
              const plugin = registered.get(p.pluginId);
              return (
                <li key={p.pluginId} title={p.pluginId}>
                  {plugin ? (
                    <BodyPartIcon icon={plugin.icon} size="lg" />
                  ) : (
                    <span className={styles.generic}>
                      <Icon icon="circus-b-calc" size="lg" />
                    </span>
                  )}
                  <div>
                    <strong>{plugin?.pluginName ?? p.pluginName}</strong>
                    <div className={styles.version}>
                      v{plugin?.version ?? p.version}
                      {!plugin && ' · Not registered'}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {plugins.length > previewLimit && (
          <Button
            size="small"
            variant="link"
            icon={
              expanded ? 'material-arrow_drop_up' : 'material-arrow_drop_down'
            }
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded
              ? 'Show less'
              : 'Show all ' + plugins.length + ' plug-ins'}
          </Button>
        )}
      </div>
    </section>
  );
};

const JobRunnersAdmin = () => {
  const { data, isFetching, refetch } = useSuspenseQuery({
    ...jobRunnersQuery(),
    refetchInterval: 2000
  });
  const { data: installed } = useSuspenseQuery(allPluginsQuery());
  const registered = new Map(installed.map(p => [p.pluginId, p]));
  return (
    <AdminContainer title="Job Runners" icon="material-dns">
      <div className={styles.actions}>
        <Link to="/admin/plugin-job-queue">
          <Icon icon="material-pending_actions" /> Job Queue
        </Link>
        <Button
          size="small"
          icon="material-autorenew"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          Refresh
        </Button>
      </div>
      {data.length ? (
        data.map(r => <Runner key={r.id} runner={r} registered={registered} />)
      ) : (
        <p>No job runners are configured.</p>
      )}
    </AdminContainer>
  );
};

export default JobRunnersAdmin;
