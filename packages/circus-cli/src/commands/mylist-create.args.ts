import { Argument, type Command } from 'commander';
import { listTypes } from '../utils/myLists.ts';

export default (program: Command) =>
  program
    .command('create')
    .description('Create a private My List and print its ID')
    .addArgument(
      new Argument('<type>', 'type of items').choices(Object.keys(listTypes))
    )
    .argument('<name>', 'list name');
