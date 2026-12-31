import { jobStage, type PluginJob } from '@utrad-ical/circus-api-schema';
import type { JobLogEntry } from '@utrad-ical/circus-api-schema/job-manager';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import type { AuthorizedFetch } from '../utils/createAuthorizedFetch.ts';
import { readSse } from '../utils/readSse.ts';
import type { CommandAction } from './CommandAction.ts';

const formatLine = (entry: JobLogEntry) => {
  const time = new Date(entry.timestamp).toTimeString().slice(0, 8);
  const message =
    entry.message?.replace(/\r?\n$/, '') ??
    ('exitCode' in entry && entry.exitCode !== null
      ? `Exit code ${entry.exitCode}`
      : '');
  return `[${time}] ${entry.type} ${message}`.trimEnd();
};

export const watchJob = async (
  fetch: AuthorizedFetch,
  jobId: string,
  output: NodeJS.WriteStream | undefined
) => {
  const path = 'plugin-jobs/' + encodeURIComponent(jobId);
  const print = (text: string) => {
    if (output)
      output.write(
        (output.isTTY ? stripVTControlCharacters(text) : text) + '\n'
      );
  };
  if (output) {
    const res = await fetch(path);
    const job = (await res.json()) as PluginJob;
    print(
      `${jobId}: ${jobStage(job)}${job.execution ? ' · ' + job.execution.runnerId : ''}`
    );
  }

  let cursor = '';
  let retries = 0;
  while (true) {
    try {
      const res = await fetch(path + '/log', {
        headers: cursor ? { 'Last-Event-ID': cursor } : {}
      });
      for await (const { type, data, id } of readSse(res)) {
        if (type === 'finish') {
          // A runner exit alone does not mean that CIRCUS saved valid results.
          print(`${jobId}: ${data}`);
          if (data !== 'finished') process.exitCode = 1;
          return;
        }
        if (type === 'failure') throw new Error(data);
        if (output) {
          if (type === 'legacy') print(JSON.parse(data));
          if (type === 'message')
            for (const line of data.split('\n'))
              print(formatLine(JSON.parse(line)));
        }
        cursor = id;
        retries = 0;
      }
    } catch (err) {
      // fetch streams throw TypeError on a broken connection.
      if (
        !(err instanceof TypeError) &&
        !(err instanceof Error && err.cause instanceof TypeError)
      )
        throw err;
    }
    if (++retries > 3)
      throw new Error(`Lost connection while watching job ${jobId}.`);
    print('Reconnecting to job log…');
    await sleep(1000);
  }
};

const action: CommandAction =
  ({ getFetch }) =>
  async (jobId: string, { quiet }: { quiet?: boolean }) =>
    watchJob(getFetch(), jobId, quiet ? undefined : process.stdout);

export default action;
