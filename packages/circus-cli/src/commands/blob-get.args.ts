import type { Command } from 'commander';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return program
    .command('get')
    .description('Download blob(s)')
    .option(
      '-o, --outdir <dir>',
      'output directory (required for multiple blobs)'
    )
    .argument('<hash...>', '40-character lowercase SHA-1 hash of the blob')
    .addHelpText(
      'after',
      formatHelp`
        Without --outdir, a single blob is written to stdout.
        With --outdir, the directory is created if needed. Existing files are never overwritten.

        Examples:
          # Download two blobs to current dir
          circus-cli blob get --outdir=. "$hash1" "$hash2"

          # Download one blob as data.bin
          circus-cli blob get a9993e364706816aba3e25717850c26c9cd0d89d > data.bin
      `
    );
};
