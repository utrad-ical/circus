import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('rename')
    .description('Rename a list you own')
    .argument('<list-id>', 'My List ID')
    .argument('<name>', 'new list name');
