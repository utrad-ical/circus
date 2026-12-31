import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('queue')
    .description(
      'Show your queued and running jobs, refreshing every 3 seconds'
    )
    .option('--once', 'print once and exit (default outside a terminal)')
    .option('--json', 'print the jobs once as a JSON array')
    .addHelpText('after', '\nPress q or Ctrl+C to stop watching.');
