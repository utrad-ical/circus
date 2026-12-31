import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('watch')
    .description('Follow a job until it finishes. Ctrl+C stops watching only.')
    .argument('<job-id>', 'job ID')
    .option('--quiet', 'wait without printing status or logs')
    .addHelpText(
      'after',
      '\nExits with status 0 only if the job finished successfully.'
    );
