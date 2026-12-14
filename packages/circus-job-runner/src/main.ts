import fs from 'node:fs/promises';
import { serve } from '@hono/node-server';
import { load } from 'js-yaml';
import { z } from 'zod';
import { runnerConfig, runnerToken } from './config.ts';
import { dockerEngine } from './docker.ts';
import { createRunner } from './runner.ts';
import { createApp } from './app.ts';

const token = process.env.CIRCUS_RUNNER_TOKEN;
if (!runnerToken.safeParse(token).success || !token)
  throw new Error('Set a valid CIRCUS_RUNNER_TOKEN');
const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.PORT ?? 8080);
const configFile = process.argv[2] ?? 'runner.yaml';
const config = runnerConfig.parse(load(await fs.readFile(configFile, 'utf8')));
config.hostWorkDir ??= runnerConfig.shape.hostWorkDir.parse(
  process.env.CIRCUS_RUNNER_HOST_WORK_DIR
);
const runner = await createRunner(config, dockerEngine(config));
const app = createApp(runner, token);
setInterval(() => void runner.sweep().catch(console.error), 30000).unref();
const server = serve(
  { fetch: app.fetch, port, hostname: process.env.IP ?? '0.0.0.0' },
  () => {
    console.log('CIRCUS job runner listening on port', port);
  }
);
// Input volumes may take longer to upload than Node's default request timeout.
if ('requestTimeout' in server) server.requestTimeout = 0;
