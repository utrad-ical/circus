import { sha1hex } from '@utrad-ical/circus-api-schema/formats';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import createSpinner from '../utils/createSpinner.ts';
import { downloadFile } from '../utils/downloadFile.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options: { outdir?: string }) => {
    const fetch = getFetch();
    const { outdir } = options;

    if (!outdir && args.length > 1) {
      throw new Error('Must specify --outdir when downloading multiple blobs');
    }

    const hashes = new Set(args);
    const schema = sha1hex();
    for (const hash of hashes) {
      if (!schema.safeParse(hash).success)
        throw new Error('Use a 40-character lowercase hexadecimal SHA-1 hash.');
    }
    if (outdir) {
      await mkdir(outdir, { recursive: true });
      console.error(`Downloading ${hashes.size} blobs to ${outdir}...`);
    }
    for (const hash of hashes) {
      const spinner = outdir
        ? createSpinner(`Downloading blob ${hash} to ${outdir}`)
        : null;
      try {
        await downloadFile(
          fetch,
          `blob/${hash}`,
          outdir ? join(outdir, hash) : undefined,
          'application/octet-stream'
        );
        spinner?.stop(`Downloaded blob ${hash} to ${outdir}`);
      } catch (err) {
        spinner?.stop(`Failed to download blob ${hash}.`, true);
        throw err;
      }
    }
  };
};

export default action;
