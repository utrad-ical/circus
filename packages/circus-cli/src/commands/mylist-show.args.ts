import { type Command, Option } from 'commander';

export default (program: Command) =>
  program
    .command('show')
    .description('Show a My List and its item IDs')
    .argument('<list-id>', 'My List ID')
    .option('--ids', 'print only the IDs, one per line')
    .addOption(new Option('--json', 'print the list as JSON').conflicts('ids'))
    .addHelpText(
      'after',
      '\nThis includes all item IDs. Use search --mylist <list-id> to find readable items.'
    );
