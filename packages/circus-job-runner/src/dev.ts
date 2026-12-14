import { existsSync } from 'node:fs';

if (!existsSync('runner.yaml') || !process.env.CIRCUS_RUNNER_TOKEN) {
  console.log(
    'Job runner disabled. Set CIRCUS_RUNNER_TOKEN in the root .env and create packages/circus-job-runner/runner.yaml.'
  );
} else {
  process.env.IP = '127.0.0.1';
  process.env.PORT = '8082';
  await import('./main.ts');
}
