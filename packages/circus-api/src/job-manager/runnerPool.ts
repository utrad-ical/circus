import type { Connection } from '@utrad-ical/circus-api-schema/job-manager';
import type { RunnerPlugin } from '@utrad-ical/circus-api-schema/job-runner';
import { createRunnerClient } from './runnerClient.ts';

export function createRunnerPool(connections: Connection[]) {
  const entries = connections.map(connection => {
    const client = createRunnerClient(connection);
    let status: 'healthy' | 'unavailable' | 'incompatible' = 'unavailable';
    let plugins: RunnerPlugin[] = [];
    let running: number | null = null;
    let retryAt = 0;
    return {
      client,
      get healthy() {
        return status === 'healthy';
      },
      get busy() {
        return retryAt > Date.now();
      },
      supports: (id: string) => plugins.some(p => p.pluginId === id),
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
          plugins = result.plugins;
        } catch {
          running = null;
          status = 'unavailable';
        }
      },
      snapshot: () => ({
        id: client.id,
        endpoint: connection.endpoint,
        maxConcurrency: client.maxConcurrency,
        status,
        plugins,
        running,
        retryAt: retryAt > Date.now() ? new Date(retryAt) : null
      })
    };
  });

  const available = (used: Map<string, number>) =>
    entries.filter(
      r =>
        r.healthy &&
        !r.busy &&
        (used.get(r.client.id) ?? 0) < r.client.maxConcurrency
    );
  return {
    refresh: (signal: AbortSignal) =>
      Promise.all(entries.map(r => r.refresh(signal))),
    snapshots: () => entries.map(r => r.snapshot()),
    find: (id: string) => entries.find(r => r.client.id === id),
    available,
    availability(pluginId: string) {
      if (entries.some(r => r.healthy && r.supports(pluginId)))
        return 'available';
      if (entries.some(r => !r.healthy)) return 'unavailable';
      return 'missing';
    }
  };
}

export type Pool = ReturnType<typeof createRunnerPool>;
