import {
  jobStage,
  type Plugin,
  type PluginJob,
  type Series
} from '@utrad-ical/circus-api-schema';
import { basename } from 'node:path';
import type { Key } from 'node:readline';
import { stripVTControlCharacters as plain, styleText } from 'node:util';
import type { AuthorizedFetch } from '../utils/createAuthorizedFetch.ts';
import { formatDate } from '../utils/searchCommand.ts';
import type { CommandAction, Prompts } from './CommandAction.ts';
import { downloadAttachment, listAttachments } from './job-attachments.ts';
import { getJob, printJson } from './job-results.ts';
import { followJobLog } from './job-watch.ts';

const date = (value: string | null) => formatDate(value, true) || '—';

const overview = async (fetch: AuthorizedFetch, job: PluginJob) => {
  const { jobId, pluginId, series, status, execution, autoRun } = job;
  const pluginResponse = await fetch('plugins/' + encodeURIComponent(pluginId));
  const plugin = (await pluginResponse.json()) as Plugin;
  const color = {
    finished: 'green',
    failed: 'red',
    processing: 'cyan',
    cancelled: 'magenta',
    invalidated: 'yellow',
    in_queue: 'yellow'
  } as const;
  const field = (key: string, value: string) =>
    console.log('  ' + styleText('cyan', key.padEnd(16)) + plain(value));
  console.log(
    '\n' +
      styleText('bold', plain(`${plugin.pluginName} v${plugin.version}`)) +
      '  ' +
      styleText(color[status], jobStage(job))
  );
  console.log(styleText('gray', plain(jobId)) + '\n');
  field('Registered', date(job.createdAt));
  field('Started', date(job.startedAt));
  field('Finished', date(job.finishedAt));
  if (job.startedAt && job.finishedAt) {
    const seconds =
      (Date.parse(job.finishedAt) - Date.parse(job.startedAt)) / 1000;
    field('Duration', seconds.toFixed(1) + ' s');
  }
  field(
    'Started by',
    autoRun
      ? `Auto Run · ${autoRun.ruleName} (attempt ${autoRun.attempt})`
      : job.userEmail
  );
  if (execution) field('Runner', execution.runnerId);
  if (job.priority !== undefined) field('Priority', String(job.priority));
  if (job.errorMessage) console.log(styleText('red', plain(job.errorMessage)));

  console.log(styleText('bold', '\nInput series'));
  for (const [i, input] of series.entries()) {
    const { seriesUid, partialVolumeDescriptor: range } = input;
    const response = await fetch('series/' + encodeURIComponent(seriesUid));
    const info = (await response.json()) as Series;
    const images =
      `${range.start}–${range.end}` +
      (range.delta === 1 ? '' : ` (step ${range.delta})`);
    const description = [info.modality, info.seriesDescription, images]
      .filter(Boolean)
      .join('  ');
    console.log(styleText('cyan', `  #${i}  `) + plain(description));
    console.log('      ' + styleText('gray', plain(seriesUid)));
  }
  console.log();
};

const askSavePath = async (prompts: Prompts, path: string) => {
  const controller = new AbortController();
  const onKey = (_: string, key: Key) => {
    if (key.name === 'escape') controller.abort();
  };
  process.stdin.on('keypress', onKey);
  try {
    return await prompts.input(
      { message: 'Save as:', default: plain(basename(path)) },
      { signal: controller.signal }
    );
  } catch (err) {
    if (!controller.signal.aborted) throw err;
  } finally {
    process.stdin.off('keypress', onKey);
  }
};

const chooseFile = async (
  fetch: AuthorizedFetch,
  prompts: Prompts,
  id: string,
  files: string[]
) => {
  let selected: string | undefined;
  while (true) {
    const path: string = await prompts.select({
      message: 'Download attachment',
      default: selected,
      choices: [
        ...files.map(value => ({ name: plain(value), value })),
        { name: 'Back', value: '' }
      ]
    });
    if (!path) return;
    selected = path;
    const out = await askSavePath(prompts, path);
    if (!out) continue;
    try {
      await downloadAttachment(fetch, id, path, out);
      console.log(styleText('green', 'Saved ' + plain(out)));
      return;
    } catch (err) {
      console.error(
        styleText(
          'red',
          plain(err instanceof Error ? err.message : String(err))
        )
      );
    }
  }
};

const chooseFeedback = async (prompts: Prompts, job: PluginJob) => {
  const index = await prompts.select({
    message: 'Feedback',
    choices: [
      ...job.feedbacks.map((fb, value) => ({
        name: `${fb.isConsensual ? 'Consensual' : 'Personal'}  ${plain(fb.userEmail)}  ${date(fb.createdAt)}`,
        value
      })),
      { name: 'Back', value: -1 }
    ]
  });
  if (index >= 0) printJson(job.feedbacks[index].data);
};

const showLog = async (fetch: AuthorizedFetch, id: string) => {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  try {
    console.log(styleText('gray', 'Ctrl+C to return to the job.'));
    await followJobLog(fetch, id, process.stdout, controller.signal);
  } catch (err) {
    if (!controller.signal.aborted) throw err;
  } finally {
    process.off('SIGINT', stop);
  }
};

const action: CommandAction =
  ({ getFetch, isInputTTY, prompts }) =>
  async (id: string, { json }: { json?: boolean }) => {
    const fetch = getFetch();
    let job = await getJob(fetch, id);
    if (json || !isInputTTY || !process.stdout.isTTY) {
      console.log(JSON.stringify(job));
      return;
    }
    await overview(fetch, job);
    let files = await listAttachments(fetch, id);
    while (true) {
      const choices = [];
      if (job.results !== null)
        choices.push({ name: 'Raw Results', value: 'results' });
      if (files.length)
        choices.push({ name: `Files (${files.length})`, value: 'files' });
      choices.push({ name: 'Log', value: 'log' });
      if (job.feedbacks.length)
        choices.push({
          name: `Feedback (${job.feedbacks.length})`,
          value: 'feedback'
        });
      choices.push({ name: 'Exit', value: 'exit' });
      const choice = await prompts.select({
        message: 'What would you like to see?',
        default: job.results === null ? 'log' : 'results',
        choices
      });
      if (choice === 'exit') return;
      if (choice === 'results') printJson(job.results);
      if (choice === 'files') await chooseFile(fetch, prompts, id, files);
      if (choice === 'feedback') await chooseFeedback(prompts, job);
      if (choice === 'log') {
        await showLog(fetch, id);
        if (job.status === 'processing' || job.status === 'in_queue') {
          job = await getJob(fetch, id);
          files = await listAttachments(fetch, id);
          await overview(fetch, job);
        }
      }
    }
  };

export default action;
