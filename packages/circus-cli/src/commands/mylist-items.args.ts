import type { Command } from 'commander';
import type { MyListItemsPatch } from '@utrad-ical/circus-api-schema';

export default (operation: MyListItemsPatch['operation']) =>
  (program: Command) =>
    program
      .command(operation)
      .description(
        operation === 'add'
          ? 'Add items to a My List'
          : 'Remove items from a My List'
      )
      .argument('<list-id>', 'My List ID')
      .argument('[ids...]', 'series UIDs, case IDs or job IDs')
      .option(
        '-f, --ids-from <file...>',
        'read IDs from files, one ID per line'
      )
      .addHelpText('after', '\nA My List can contain up to 1000 items.');
