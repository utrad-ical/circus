import { type Command, Option } from 'commander';
import { addExportOptions } from '../utils/exportVolume.ts';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) =>
  addExportOptions(
    program
      .command('export')
      .description('Download finished jobs with results and feedback')
  )
    .argument('[job-id...]', 'job IDs to use unless --ids-from is specified')
    .option(
      '-f, --ids-from <file...>',
      'read job IDs from files, one ID per line'
    )
    .option('--skip-on-error', 'continue with the next job after a failure')
    .option('-n, --no-attachments', 'save job.json only')
    .addOption(
      new Option(
        '--include <glob...>',
        'include only matching files under output/'
      ).conflicts('attachments')
    )
    .addHelpText(
      'after',
      formatHelp`
      Each job directory contains job.json (including results and feedback)
      and output/ (all output files and logs by default). Use --tgz or --zip
      to keep an archive per job. Existing outputs are never overwritten.

      Only finished jobs can be exported. With --skip-on-error, the command
      continues after a failure and exits with status 1 if any job failed.

      Examples:
        circus-cli job export <job-id> --include '*.raw' '*.mhd'
        circus-cli job export --ids-from jobs.txt -n -o ./results
    `
    );
