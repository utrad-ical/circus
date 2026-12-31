import type { Command } from 'commander';
import { addExportOptions } from '../utils/exportVolume.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return addExportOptions(
    program
      .command('export')
      .description('Download each series as a separate MHD volume')
  )
    .option(
      '-f, --ids-from <file...>',
      'read series UIDs from files, one UID per line'
    )
    .option('--skip-on-error', 'continue with the next series after a failure')
    .argument('[series...]', 'series UIDs, optionally with :start:end:delta')
    .addHelpText(
      'after',
      formatHelp`
        Each series is saved in its own directory named after the series UID
        (0.mhd, 0.raw, 0.json). Use --tgz or --zip to save one archive per series.
        Specify only one image range per UID. Existing files and directories are never overwritten.

        By default, only the first continuous range of image numbers is exported.
        Use "series pack-for-job" to package multiple inputs for one CAD job.

        Examples:
          circus-cli series export 1.2.3 1.2.4 -o ./volumes
          circus-cli series export --ids-from series.txt --skip-on-error
      `
    );
};
