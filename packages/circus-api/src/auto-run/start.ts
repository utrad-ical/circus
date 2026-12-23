import { setTimeout as delay } from 'node:timers/promises';
import { readSettings } from './settings.ts';
import { scan, type AutoRunDeps } from './scan.ts';

export const startAutoRun = (deps: AutoRunDeps) => {
  const controller = new AbortController();
  const { signal } = controller;
  const run = async () => {
    while (!signal.aborted) {
      try {
        const { settings, updatedAt } = await readSettings(deps.models);
        if (settings.enabled && updatedAt) {
          const rules = await deps.models.autoRunRule.findAll({
            enabled: true
          });
          const { eligible } = await scan(deps, settings, {
            rules,
            updatedAt,
            signal
          });
          if (eligible)
            deps.logger.info(
              { registered: eligible },
              'Auto Run registered jobs'
            );
        }
      } catch (err) {
        deps.logger.error({ err }, 'Auto Run scan failed');
      }
      await delay(60_000, undefined, { signal }).catch(() => {});
    }
  };
  const running = run();
  return async () => {
    controller.abort();
    await running;
  };
};
