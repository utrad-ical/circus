import type { Command } from 'commander';
import { addExportOptions } from '../utils/exportVolume.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return addExportOptions(
    program
      .command('pack-for-job')
      .description('Pack up to 10 series as inputs for a single CAD job')
  )
    .argument('[series...]', 'series UID, optionally with :start:end:delta')
    .addHelpText(
      'after',
      formatHelp`
        The input volumes (0.mhd, 0.raw, 0.json, 1.mhd, ...) are saved together
        in a directory named after the first series UID. Use --tgz or --zip
        to save an archive. Existing files and directories are never overwritten.

        Each series can have the range of images to use, as "uid:start:end:delta".
        By default, only the first continuous range of each series is used.

        Without series, you can choose them interactively.

        Examples:
          # Download one series
          circus-cli series pack-for-job 1.2.840.113619.2.55

          # Download two series, using every other image of the first one
          circus-cli series pack-for-job 1.2.840.113619.2.55:1:31:2 1.2.840.113619.2.56
      `
    );
};
