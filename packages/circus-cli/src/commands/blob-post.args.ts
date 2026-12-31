import type { Command } from 'commander';
import formatHelp from '../utils/formatHelp.ts';

export default (program: Command) => {
  return program
    .command('post')
    .description('Upload blob(s)')
    .argument('[file...]', 'the files to upload')
    .addHelpText(
      'after',
      formatHelp`
        This command uploads one or more blobs to CIRCUS API Server.
        If no files are specified as arguments, the data is read from stdin.
        Each blob can be up to 20 MiB. Its SHA-1 hash is written to stdout after upload.

        Examples:
          # Upload one file via stdin
          circus-cli blob post < blob.bin

          # Upload three files
          circus-cli blob post blob1.bin blob2.bin blob3.bin
      `
    );
};
