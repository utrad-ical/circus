import { open, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';

export const downloadFile = async (
  fetch: AuthorizedFetch,
  url: string,
  out?: string,
  type?: string
) => {
  const file = out === undefined ? undefined : await open(out, 'wx');
  try {
    const res = await fetch(url, { expect: { status: 200, type } });
    if (!res.body) throw new Error('Empty download response.');
    if (file) await pipeline(res.body, file.createWriteStream());
    else await pipeline(res.body, process.stdout, { end: false });
  } catch (err) {
    if (file) {
      await file.close();
      await unlink(out!);
    }
    throw err;
  }
};
