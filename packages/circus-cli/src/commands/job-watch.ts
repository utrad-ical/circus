import { jobStage } from '@utrad-ical/circus-api-schema';
import type { JobLogEntry } from '@utrad-ical/circus-api-schema/job-manager';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
import type { AuthorizedFetch } from '../utils/createAuthorizedFetch.ts';
import { getJob } from './job-results.ts';
import { readSse } from '../utils/readSse.ts';
import type { CommandAction } from './CommandAction.ts';

const colors = {
  manager: 'cyan',
  stdout: 'gray',
  stderr: 'red',
  finished: 'green',
  failed: 'red',
  cancelled: 'magenta'
} as const;

const formatLine = (entry: JobLogEntry, output: NodeJS.WriteStream) => {
  const time = new Date(entry.timestamp).toTimeString().slice(0, 8);
  const source = entry.type.padEnd(9);
  const header = `${time}  ${source} `;
  const message = stripVTControlCharacters(
    entry.message ??
      ('exitCode' in entry && entry.exitCode !== null
        ? `Exit code ${entry.exitCode}`
        : '')
  )
    .replace(/\r?\n$/, '')
    .replaceAll(/\r?\n/g, '\n' + ' '.repeat(header.length));
  if (!output.isTTY) return (header + message).trimEnd();

  const options = { stream: output };
  const timestamp = styleText('gray', time, options);
  const label = styleText(colors[entry.type], source, options);
  const body =
    entry.type === 'stderr' || entry.type === 'failed'
      ? styleText('red', message, options)
      : message;
  return `${timestamp}  ${label} ${body}`.trimEnd();
};

export const followJobLog = async (
  fetch: AuthorizedFetch,
  jobId: string,
  output: NodeJS.WriteStream | undefined,
  signal?: AbortSignal
) => {
  const path = 'plugin-jobs/' + encodeURIComponent(jobId);
  const print = (text: string) => {
    if (output)
      output.write(
        (output.isTTY ? stripVTControlCharacters(text) : text) + '\n'
      );
  };
  let cursor = '';
  let retries = 0;
  // A queued job can send only heartbeats for a long time.
  const resetRetries = () => {
    retries = 0;
  };
  while (true) {
    try {
      const res = await fetch(path + '/log', {
        signal,
        expect: { status: 200, type: 'text/event-stream' },
        headers: cursor ? { 'Last-Event-ID': cursor } : {}
      });
      for await (const { type, data, id } of readSse(res, resetRetries)) {
        if (type === 'finish') {
          // A runner exit alone does not mean that CIRCUS saved valid results.
          print(`${jobId}: ${data}`);
          return data;
        }
        if (type === 'failure') throw new Error(data);
        if (output) {
          if (type === 'legacy') print(JSON.parse(data));
          if (type === 'message')
            for (const line of data.split('\n'))
              output.write(formatLine(JSON.parse(line), output) + '\n');
        }
        cursor = id;
        resetRetries();
      }
    } catch (err) {
      const networkError =
        err instanceof TypeError ||
        (err instanceof Error && err.cause instanceof TypeError);
      const gatewayError =
        err instanceof Error &&
        'status' in err &&
        (err.status === 502 || err.status === 503 || err.status === 504);
      if (!networkError && !gatewayError) throw err;
    }
    if (++retries > 3)
      throw new Error(`Lost connection while watching job ${jobId}.`);
    if (output) console.error('Reconnecting to job log…');
    await sleep(1000, undefined, { signal });
  }
};

export const watchJob = async (
  fetch: AuthorizedFetch,
  jobId: string,
  output: NodeJS.WriteStream | undefined
) => {
  if (output) {
    const job = await getJob(fetch, jobId);
    output.write(
      stripVTControlCharacters(
        `${jobId}: ${jobStage(job)}${job.execution ? ' · ' + job.execution.runnerId : ''}`
      ) + '\n'
    );
  }

  const status = await followJobLog(fetch, jobId, output);
  if (status !== 'finished') process.exitCode = 1;
};

const action: CommandAction =
  ({ getFetch }) =>
  async (jobId: string, { quiet }: { quiet?: boolean }) =>
    watchJob(getFetch(), jobId, quiet ? undefined : process.stdout);

export default action;
