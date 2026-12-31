import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('show')
    .description('Inspect a job, its results, files, log and feedback')
    .argument('<job-id>', 'job ID')
    .option(
      '--json',
      'print the complete job as JSON (default outside a terminal)'
    );
