import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('change-domain')
    .description('Change the domain of one series (requires Manage Server)')
    .argument('<seriesUid>', 'Series Instance UID')
    .requiredOption('--to <domain>', 'destination domain');
