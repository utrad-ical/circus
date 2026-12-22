import { once } from 'node:events';
import fs from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { createStdoutLogger } from '@utrad-ical/circus-lib';
import { load } from 'js-yaml';
import { z } from 'zod';
import { runnerConfig, runnerToken } from './config.ts';
import { dockerEngine } from './docker.ts';
import { createRunner } from './runner.ts';
import { createApp } from './app.ts';

let logger = createStdoutLogger('job-runner');
try {
  const { CIRCUS_RUNNER_TOKEN: token, PORT: port } = z
    .object({
      CIRCUS_RUNNER_TOKEN: runnerToken,
      PORT: z.coerce.number().int().min(1).max(65535).default(8080)
    })
    .parse(process.env);
  const configFile = process.argv[2] ?? 'runner.yaml';
  const config = runnerConfig.parse(
    load(await fs.readFile(configFile, 'utf8'))
  );
  config.hostWorkDir ??= runnerConfig.shape.hostWorkDir.parse(
    process.env.CIRCUS_RUNNER_HOST_WORK_DIR
  );
  logger = logger.child({ runnerId: config.id });
  logger.info('CIRCUS job runner starting');
  const runner = await createRunner(
    config,
    dockerEngine(config, logger),
    logger
  );
  const app = createApp(runner, token);
  if (!runner.startupError)
    setInterval(() => {
      void runner
        .sweep()
        .catch(err =>
          logger.error({ err }, 'Failed to remove expired executions')
        );
    }, 30000).unref();
  const server = serve({
    fetch: app.fetch,
    port,
    hostname: process.env.IP ?? '0.0.0.0'
  });
  // Input volumes may take longer to upload than Node's default request timeout.
  if ('requestTimeout' in server) server.requestTimeout = 0;
  await once(server, 'listening');
  logger.info(
    { port, pluginCount: runner.plugins.size },
    'CIRCUS job runner listening'
  );
} catch (err) {
  const issues =
    err instanceof z.ZodError
      ? err.issues.map(({ path, code }) => ({ path, code }))
      : undefined;
  logger.error({ err, issues }, 'CIRCUS job runner failed to start');
  process.exit(1);
}
