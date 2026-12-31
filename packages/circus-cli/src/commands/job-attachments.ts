import { getJson } from '../utils/api.ts';
import { downloadFile } from '../utils/downloadFile.ts';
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
  await downloadFile(fetch, url, out);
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
