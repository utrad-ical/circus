import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('results')
    .description('Print the raw CAD results as JSON')
    .argument('<job-id>', 'job ID');
