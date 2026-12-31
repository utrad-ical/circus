import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('delete')
    .description(
      'Delete a list you own, keeping the series, cases or jobs in it'
    )
    .argument('<list-id>', 'My List ID')
    .option('-y, --yes', 'skip the confirmation prompt');
