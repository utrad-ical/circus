import { setTimeout as delay } from 'node:timers/promises';
import { scan, type AutoRunnerDeps } from './scan.ts';

export const startAutoRunner = (deps: AutoRunnerDeps) => {
  const controller = new AbortController();
  const { signal } = controller;
  const run = async () => {
    let version: number | undefined;
    let next = 0;
    while (!signal.aborted) {
      try {
        const config = await deps.models.autoRunner.findById('settings');
        if (
          config?.settings.enabled &&
          (version !== config.version || Date.now() >= next)
        ) {
          version = config.version;
          const { eligible } = await scan(deps, config.settings, {
            version,
            signal
          });
          if (eligible)
            deps.logger.info(
              { registered: eligible },
              'Auto Runner registered jobs'
            );
          next = Date.now() + config.settings.intervalSeconds * 1000;
        }
      } catch (err) {
        deps.logger.error({ err }, 'Auto Runner scan failed');
        next = Date.now() + 60_000;
      }
      // Pick up edits without waiting for a long registration interval.
      const wait = next > Date.now() ? Math.min(next - Date.now(), 5000) : 5000;
      await delay(wait, undefined, { signal }).catch(() => {});
    }
  };
  const running = run();
  return async () => {
    controller.abort();
    await running;
  };
};
