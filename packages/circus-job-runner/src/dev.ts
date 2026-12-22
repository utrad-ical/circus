import { existsSync } from 'node:fs';
import { createStdoutLogger } from '@utrad-ical/circus-lib';

if (!existsSync('runner.yaml') || !process.env.CIRCUS_RUNNER_TOKEN) {
  createStdoutLogger('job-runner').info(
    'Job runner disabled. Set CIRCUS_RUNNER_TOKEN in the root .env and create packages/circus-job-runner/runner.yaml.'
  );
} else {
  process.env.IP = '127.0.0.1';
  process.env.PORT = '8082';
  await import('./main.ts');
}
