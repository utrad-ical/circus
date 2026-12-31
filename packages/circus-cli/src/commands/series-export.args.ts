import type { Command } from 'commander';
import { addExportOptions } from '../utils/exportVolume.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return addExportOptions(
    program
      .command('export')
      .description('Download series as the input volumes of CIRCUS CS plug-ins')
  )
    .argument('[series...]', 'series UID, optionally with :start:end:delta')
    .addHelpText(
      'after',
      formatHelp`
        The input volumes (0.mhd, 0.raw, 0.json, 1.mhd, ...) are saved together
        in a directory named after the first series UID. Use --tgz or --zip
        to save an archive. Existing files and directories are never overwritten.

        Each series can have the range of images to use, as "uid:start:end:delta".
        Without it, the first range of the series is used. Up to 10 series.

        Without series, you can choose them interactively.

        Examples:
          # Download one series
          circus-cli series export 1.2.840.113619.2.55

          # Download two series, using every other image of the first one
          circus-cli series export 1.2.840.113619.2.55:1:31:2 1.2.840.113619.2.56
      `
    );
};
