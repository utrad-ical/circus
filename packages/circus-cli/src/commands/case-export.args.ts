import type { Command } from 'commander';
import { addExportOptions } from '../utils/exportVolume.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return addExportOptions(
    program
      .command('export')
      .description('Download CIRCUS DB cases in MHD format')
  )
    .option('-f, --file', 'read list of case IDs from file')
    .option(
      '--full-original-volume',
      'export all the images of the original series as they are'
    )
    .option('-c, --combined', 'export combined label files')
    .option('-l, --crlf', 'use CRLF instead of LF for line endings')
    .option('--skip-on-error', 'continue with the next case after a failure')
    .argument(
      '<case-id...>',
      'case ID, or file containing IDs when --file is used'
    )
    .addHelpText(
      'after',
      formatHelp`
        Each case is saved in its own directory named after the case ID.
        Use --tgz or --zip to save one archive per case. Existing files and
        directories are never overwritten. With --skip-on-error the command
        continues after a failure and exits with status 1 if any case failed.

        By default, each volume is the one used in the case, which the labels fit.
        With "--full-original-volume", each volume has all the images of the original series,
        and the labels are not converted ("originalSeriesMeta" in data.json
        has the image numbers of the series).

        Examples:
          # Download one case
          circus-cli case export -o ~/data a2b4c6e8f

          # Download one archive per case listed in a file
          circus-cli case export --file case-ids.txt --tgz
      `
    );
};
