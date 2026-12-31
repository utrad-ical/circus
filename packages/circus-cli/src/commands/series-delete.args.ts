import type { Command } from 'commander';

export default (program: Command) =>
  program
    .command('delete')
    .description(
      'Permanently delete a series and all its DICOM images. Cases and jobs referencing the series prevent deletion.'
    )
    .argument('<series-uid>', 'series instance UID')
    .option('-y, --yes', 'skip the confirmation prompt')
    .option(
      '--force',
      'allow deletion even if the series is in My Lists, removing it from all of them'
    );
