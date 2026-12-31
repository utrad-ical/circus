import { sha1hex } from '@utrad-ical/circus-api-schema/formats';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import createSpinner from '../utils/createSpinner.ts';
import { downloadFile } from '../utils/downloadFile.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (args: string[], options: { out?: string }) => {
    const fetch = getFetch();
    const { out } = options;

    if (!out && args.length > 1) {
      throw new Error('Must specify --out when downloading multiple blobs');
    }

    const hashes = new Set(args);
    const schema = sha1hex();
    for (const hash of hashes) {
      if (!schema.safeParse(hash).success)
        throw new Error('Use a 40-character lowercase hexadecimal SHA-1 hash.');
    }
    if (out) {
      await mkdir(out, { recursive: true });
      console.error(`Downloading ${hashes.size} blobs to ${out}...`);
    }
    for (const hash of hashes) {
      const spinner = out
        ? createSpinner(`Downloading blob ${hash} to ${out}`)
        : null;
      try {
        await downloadFile(
          fetch,
          `blob/${hash}`,
          out ? join(out, hash) : undefined,
          'application/octet-stream'
        );
        spinner?.stop(`Downloaded blob ${hash} to ${out}`);
      } catch (err) {
        spinner?.stop(`Failed to download blob ${hash}.`, true);
        throw err;
      }
    }
  };
};

export default action;
