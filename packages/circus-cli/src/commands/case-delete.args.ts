import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('delete')
    .description(
      'Permanently delete a case and all its revisions, keeping the original images'
    )
    .argument('<case-id>', 'case ID to delete')
    .option('-y, --yes', 'skip the confirmation prompt')
    .option(
      '--force',
      'allow deletion even if the case is in My Lists, removing it from all of them'
    );
