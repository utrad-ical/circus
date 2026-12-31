import { maxBlobBytes } from '@utrad-ical/circus-api-schema';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { fetchWithSpinner } from '../utils/createAuthorizedFetch.ts';
import sha1 from '../utils/sha1.ts';
import type { CommandAction } from './CommandAction.ts';

const action: CommandAction = ({ getFetch }) => {
  return async (files: string[]) => {
    const fetch = getFetch();

    const upload = async (input: Readable, src: string) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of input) {
        bytes += chunk.length;
        if (bytes > maxBlobBytes)
          throw new Error(
            `${src} exceeds the BLOB size limit of ${maxBlobBytes / 1024 / 1024} MiB.`
          );
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks, bytes);
      const hash = sha1(data);
      await fetchWithSpinner(
        fetch,
        `Uploading from ${src}, hash: ${hash}`,
        `blob/${hash}`,
        {
          method: 'PUT',
          expect: { status: 201, type: null },
          headers: { 'Content-Type': 'application/octet-stream' },
          body: data
        }
      );
      console.log(hash);
    };

    if (files.length === 0) {
      await upload(process.stdin, 'stdin');
    } else {
      for (const file of files) await upload(createReadStream(file), file);
    }
  };
};

export default action;
