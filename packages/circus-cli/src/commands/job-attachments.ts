import { getJson } from '../utils/api.ts';
import { promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { stripVTControlCharacters } from 'node:util';
import type { AuthorizedFetch } from '../utils/createAuthorizedFetch.ts';
import type { CommandAction } from './CommandAction.ts';

const base = (id: string) =>
  'plugin-jobs/' + encodeURIComponent(id) + '/attachment';

export const listAttachments = async (
  fetch: AuthorizedFetch,
  id: string
): Promise<string[]> => getJson<string[]>(fetch, base(id));

export const downloadAttachment = async (
  fetch: AuthorizedFetch,
  id: string,
  path: string,
  out?: string
) => {
  const parts = path.split('/');
  if (parts.some(p => !p || p === '..' || p === '.' || p.includes('\\')))
    throw new Error('Specify a relative attachment path.');
  const url = base(id) + '/' + parts.map(encodeURIComponent).join('/');
  if (!out) {
    const res = await fetch(url, { expect: { status: 200 } });
    if (res.body) await pipeline(res.body, process.stdout, { end: false });
    return;
  }
  const file = await fs.open(out, 'wx');
  try {
    const res = await fetch(url, { expect: { status: 200 } });
    if (!res.body) throw new Error('Empty download response.');
    await pipeline(res.body, file.createWriteStream());
  } catch (err) {
    await file.close();
    await fs.unlink(out);
    throw err;
  }
};

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string, path: string | undefined, { out }: { out?: string }) => {
    if (path !== undefined)
      return downloadAttachment(getFetch(), id, path, out);
    if (out) throw new Error('Specify the attachment path when using --out.');
    for (const name of await listAttachments(getFetch(), id))
      console.log(process.stdout.isTTY ? stripVTControlCharacters(name) : name);
  };

export default action;
