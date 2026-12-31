import type { Command } from 'commander';

const descriptions = {
  add: 'Add a tag to the specified cases',
  remove: 'Remove a tag from the specified cases',
  clear: 'Remove all tags from the specified cases'
};

export type TagOperation = keyof typeof descriptions;

export default (operation: TagOperation) => (program: Command) => {
  const command = program
    .command(operation)
    .description(descriptions[operation]);
  if (operation === 'clear')
    command.option('-y, --yes', 'skip the confirmation prompt');
  else command.argument('<tag>', 'tag name');
  return command
    .argument('[case-id...]', 'case IDs to update')
    .option(
      '-f, --ids-from <file...>',
      'read case IDs from files, one ID per line'
    )
    .addHelpText(
      'after',
      '\nSpecify up to 1000 cases, directly or with --ids-from.'
    );
};
