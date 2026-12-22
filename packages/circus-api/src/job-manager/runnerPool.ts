import {
  isRunnerReady,
  type Connection,
  type JobRunners
} from '@utrad-ical/circus-api-schema/job-manager';
import type {
  RunnerPlugin,
  RunnerPluginError
} from '@utrad-ical/circus-api-schema/job-runner';
import { createRunnerClient, Unavailable } from './runnerClient.ts';

export const createRunnerPool = (connections: Connection[]) => {
  const disabled = new Map<string, Set<string>>();
  const entries = connections.map(connection => {
    const client = createRunnerClient(connection);
    let status: JobRunners[number]['status'] = 'unavailable';
    let plugins: RunnerPlugin[] = [];
    let pluginErrors: RunnerPluginError[] = [];
    let running: number | null = null;
    let retryAt = 0;
    let version: string | null = null;
    let checkedAt: Date | null = null;
    let error: string | null = null;
    const enabled = (pluginId: string) =>
      !disabled.get(pluginId)?.has(client.id);
    const supports = (id: string) => plugins.some(p => p.pluginId === id);
    return {
      client,
      get ready() {
        return isRunnerReady(status);
      },
      get busy() {
        return retryAt > Date.now();
      },
      supports,
      enabled,
      canRun: (id: string) => enabled(id) && supports(id),
      enabledIds: () => plugins.map(p => p.pluginId).filter(enabled),
      defer(seconds: number) {
        retryAt = Date.now() + seconds * 1000;
      },
      async refresh(signal: AbortSignal) {
        try {
          const result = await client.probe(
            AbortSignal.any([signal, AbortSignal.timeout(5000)])
          );
          running = result.running;
          status = result.status;
          // A skipped catalog check preserves the last known images for waiting reasons.
          plugins = result.plugins ?? plugins;
          pluginErrors = result.pluginErrors;
          version = result.version;
          error = result.error;
        } catch (err) {
          running = null;
          status = 'unavailable';
          pluginErrors = [];
          error =
            err instanceof Unavailable
              ? err.message
              : err instanceof Error && err.name === 'TimeoutError'
                ? 'Health check timed out'
                : 'Invalid runner response';
        } finally {
          checkedAt = new Date();
        }
      },
      snapshot: () => ({
        id: client.id,
        endpoint: connection.endpoint,
        maxConcurrency: client.maxConcurrency,
        status,
        version,
        checkedAt,
        error,
        pluginErrors,
        plugins: plugins.map(p => ({ ...p, enabled: enabled(p.pluginId) })),
        running,
        retryAt: retryAt > Date.now() ? new Date(retryAt) : null
      })
    };
  });

  const available = (used: Map<string, string[]>) =>
    entries.filter(
      r =>
        r.ready &&
        !r.busy &&
        (used.get(r.client.id)?.length ?? 0) < r.client.maxConcurrency
    );
  return {
    setDisabledRunners(pluginId: string, ids: string[]) {
      if (ids.length) disabled.set(pluginId, new Set(ids));
      else disabled.delete(pluginId);
    },
    refresh: (signal: AbortSignal) =>
      Promise.all(entries.map(r => r.refresh(signal))),
    snapshots: () => entries.map(r => r.snapshot()),
    find: (id: string) => entries.find(r => r.client.id === id),
    available,
    availability(pluginId: string) {
      const matching = entries.filter(r => r.supports(pluginId));
      const enabled = matching.filter(r => r.enabled(pluginId));
      if (enabled.some(r => r.ready)) return 'available';
      if (matching.length && !enabled.length) return 'disabled';
      if (entries.some(r => !r.ready)) return 'unavailable';
      return 'missing';
    }
  };
};

export type Pool = ReturnType<typeof createRunnerPool>;
