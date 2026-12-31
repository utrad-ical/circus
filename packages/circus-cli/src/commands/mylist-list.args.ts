import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('list')
    .description('List your My Lists and those shared with you')
    .option('--json', 'print the lists as JSON');
