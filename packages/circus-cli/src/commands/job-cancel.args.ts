import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('cancel')
    .description('Cancel queued jobs, one request per job')
    .option('--kill', 'also request cancellation of jobs already in progress')
    .argument('<job-id...>', 'job IDs to cancel');
