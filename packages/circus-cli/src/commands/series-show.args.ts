import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('show')
    .description('Show a series, its image numbers and DICOM parameters')
    .argument('<series-uid>', 'series instance UID')
    .option(
      '--json',
      'print the complete series with DICOM parameters as JSON (default outside a terminal)'
    );
