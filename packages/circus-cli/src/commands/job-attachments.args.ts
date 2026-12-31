import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('attachments')
    .description('List output files or download one attachment')
    .argument('<job-id>', 'job ID')
    .argument('[path]', 'relative path in the job output directory')
    .option(
      '-o, --out <file>',
      'save the file instead of writing it to stdout'
    );
