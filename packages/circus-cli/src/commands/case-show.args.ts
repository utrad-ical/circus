import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('show')
    .description('Show a case and its latest revision')
    .argument('<case-id>', 'case ID')
    .option(
      '--json',
      'print the complete case with all revisions as JSON (default outside a terminal)'
    );
