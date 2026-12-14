import React, { useState } from 'react';
import {
  useSuspenseQuery,
  useMutation,
  useQueryClient
} from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JobRunners } from '@utrad-ical/circus-api-schema/job-manager';
import type { Plugin } from '@utrad-ical/circus-api-schema';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Icon from '#components/Icon.tsx';
import Button from '#components/Button.tsx';
import { confirm } from '#components/dialogs.tsx';
import { api } from '#utils/api.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import AdminContainer from './AdminContainer.tsx';
import { allPluginsQuery, jobRunnersQuery } from '../../queries.ts';
import styles from './JobRunnersAdmin.module.css';

const previewLimit = 6;

type RunnerProps = {
  runner: JobRunners[number];
  registered: Map<string, Plugin>;
};
type RunnerPlugins = JobRunners[number]['plugins'];

const PluginList = (props: {
  plugins: RunnerPlugins;
  registered: Map<string, Plugin>;
  onToggle: (plugin: Plugin, enabled: boolean) => void;
  pending: boolean;
}) => {
  const { plugins, registered, onToggle, pending } = props;
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? plugins : plugins.slice(0, previewLimit);
  if (!shown.length) return null;
  return (
    <>
      <ul className={styles.list}>
        {shown.map(p => {
          const plugin = registered.get(p.pluginId);
          return (
            <li
              key={p.pluginId}
              title={p.pluginId}
              className={plugin && !p.enabled ? styles.disabled : undefined}
            >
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
                </div>
              </div>
              {plugin && (
                <Button
                  size="xsmall"
                  disabled={pending}
                  title={
                    (p.enabled ? 'Disable ' : 'Enable ') +
                    plugin.pluginName +
                    ' on this runner'
                  }
                  onClick={() => onToggle(plugin, !p.enabled)}
                >
                  {p.enabled ? 'Disable' : 'Enable'}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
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
          {expanded ? 'Show less' : 'Show all ' + plugins.length + ' plug-ins'}
        </Button>
      )}
    </>
  );
};

const Runner = (props: RunnerProps) => {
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
  const client = useQueryClient();
  const toggle = useMutation({
    mutationFn: async ({
      plugin,
      enabled
    }: {
      plugin: Plugin;
      enabled: boolean;
    }) => {
      const url = 'admin/plugins/' + plugin.pluginId + '/runners/' + id;
      const other = client
        .getQueryData(jobRunnersQuery().queryKey)
        ?.some(
          r =>
            r.id !== id &&
            r.plugins.some(p => p.pluginId === plugin.pluginId && p.enabled)
        );
      if (enabled || other) {
        try {
          await api(url, {
            method: 'PATCH',
            data: { enabled },
            handleErrors: [409]
          });
          return;
        } catch (error) {
          // Another administrator may have disabled the other runner meanwhile.
          if (!(error instanceof ApiHttpError) || error.response.status !== 409)
            throw error;
        }
      }
      if (
        await confirm(
          <>
            <strong>
              {plugin.pluginName} v{plugin.version}
            </strong>{' '}
            will be disabled on all matching runners. New and queued jobs will
            wait until a runner is enabled. Jobs already running will continue.
          </>,
          { title: 'Disable on the last runner?', icon: 'material-warning' }
        )
      )
        await api(url, {
          method: 'PATCH',
          data: { enabled: false, confirmDisableLast: true }
        });
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: jobRunnersQuery().queryKey })
  });
  const active = plugins.filter(p => registered.has(p.pluginId) && p.enabled);
  const disabled = plugins.filter(
    p => registered.has(p.pluginId) && !p.enabled
  );
  const unregistered = plugins.filter(p => !registered.has(p.pluginId));
  const listProps = {
    registered,
    pending: toggle.isPending,
    onToggle: (plugin: Plugin, enabled: boolean) =>
      toggle.mutate({ plugin, enabled })
  };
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
        {!healthy && <p>Showing the last known plug-in list.</p>}
        <strong>Active Plug-ins ({active.length})</strong>
        <PluginList plugins={active} {...listProps} />
        {disabled.length > 0 && (
          <details open>
            <summary>Disabled ({disabled.length})</summary>
            <PluginList plugins={disabled} {...listProps} />
          </details>
        )}
        {unregistered.length > 0 && (
          <details>
            <summary>Unregistered ({unregistered.length})</summary>
            <PluginList plugins={unregistered} {...listProps} />
            {healthy && (
              <Link to="/admin/plugins">
                Register in CAD Plug-ins <Icon icon="material-chevron_right" />
              </Link>
            )}
          </details>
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
