import { getJson } from '../utils/api.ts';
import type { PluginJob } from '@utrad-ical/circus-api-schema';
import { styleText } from 'node:util';
import type { AuthorizedFetch } from '../utils/createAuthorizedFetch.ts';
import type { CommandAction } from './CommandAction.ts';

export const getJob = async (
  fetch: AuthorizedFetch,
  id: string
): Promise<PluginJob> =>
  getJson<PluginJob>(fetch, 'plugin-jobs/' + encodeURIComponent(id));

export const printJson = (value: unknown) => {
  if (!process.stdout.isTTY) return console.log(JSON.stringify(value));
  const text = JSON.stringify(value, null, 2);
  console.log(
    text.replace(
      /"(?:[^"\\]|\\.)*"(:)?|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
      (token, key) =>
        styleText(
          key ? 'cyan' : token.startsWith('"') ? 'green' : 'yellow',
          token
        )
    )
  );
};

const action: CommandAction =
  ({ getFetch }) =>
  async (id: string) => {
    const job = await getJob(getFetch(), id);
    if (job.results === null)
      throw new Error(`Job ${id} has no results (status: ${job.status}).`);
    printJson(job.results);
  };

export default action;
