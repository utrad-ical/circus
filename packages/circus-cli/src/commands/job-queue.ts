import {
  jobQueueState,
  jobStage,
  type Plugin,
  type PluginJob,
  type SearchResponse
} from '@utrad-ical/circus-api-schema';
import easyTable from 'easy-table';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters, styleText } from 'node:util';
import { fit } from '../utils/createSpinner.ts';
import type { CommandAction } from './CommandAction.ts';

const colors = {
  running: 'green',
  processing: 'cyan',
  waiting: 'yellow',
  blocked: 'red',
  cancelling: 'magenta'
} as const;

const statusText = (job: PluginJob) => {
  const label = jobStage(job);
  return process.stdout.isTTY
    ? styleText(colors[jobQueueState(job)], label)
    : label;
};

interface Options {
  once?: boolean;
  json?: boolean;
}

const action: CommandAction = ({ getFetch, isInputTTY }) => {
  return async ({ once, json }: Options) => {
    const fetch = getFetch();
    const { stdin, stdout } = process;
    const watch = !once && !json && isInputTTY && stdout.isTTY;
    const controller = new AbortController();
    const { signal } = controller;
    const plugins = new Map<string, string>();
    const show = async () => {
      const limit = watch ? Math.max(1, stdout.rows - 4) : 200;
      const jobs: PluginJob[] = [];
      let total: number;
      for (let page = 1; ; page++) {
        const res = await fetch(
          `plugin-job-queue?limit=${limit}&page=${page}`,
          { signal }
        );
        const result = (await res.json()) as SearchResponse<PluginJob>;
        jobs.push(...result.items);
        total = result.totalItems;
        if (watch || result.items.length < limit || jobs.length >= total) break;
      }
      if (json) {
        console.log(JSON.stringify(jobs, null, 2));
        return;
      }
      if (jobs.some(job => !plugins.has(job.pluginId))) {
        const res = await fetch('plugins', { signal });
        for (const p of (await res.json()) as Plugin[])
          plugins.set(
            p.pluginId,
            stripVTControlCharacters(`${p.pluginName} v${p.version}`)
          );
        for (const { pluginId } of jobs)
          if (!plugins.has(pluginId)) plugins.set(pluginId, pluginId);
      }
      const rows = jobs.map(job => ({
        'job ID': job.jobId,
        'plug-in': plugins.get(job.pluginId),
        priority: job.priority,
        runner: job.execution?.runnerId ?? '-',
        status: statusText(job)
      }));
      const table = rows.length
        ? easyTable.print(rows).trimEnd()
        : 'No jobs in the queue.';
      if (!watch) {
        console.log(table);
        return;
      }
      let visible = rows.length;
      let lines = table.split('\n').map(line => line.trimEnd());
      if (
        rows.length &&
        lines
          .map(stripVTControlCharacters)
          .some(line => fit(line, stdout.columns) !== line)
      ) {
        visible = Math.min(
          rows.length,
          Math.max(1, Math.floor((stdout.rows - 2) / 2))
        );
        lines = rows.slice(0, visible).flatMap((row, i) => {
          const label = jobStage(jobs[i]);
          const detail = fit(
            `  ${label} · priority ${row.priority} · ${row.runner}`,
            stdout.columns
          );
          return [
            fit(`${row['job ID']}  ${row['plug-in']}`, stdout.columns),
            detail.replace(label, row.status)
          ];
        });
      }
      lines.unshift(
        fit(`Job queue · ${visible} of ${total} · q to quit`, stdout.columns)
      );
      stdout.write('\x1b[H\x1b[J' + lines.join('\n'));
    };
    if (!watch) return show();

    const stop = () => controller.abort();
    const onKey = (key: Buffer) => {
      if (key.includes(3) || key.toString() === 'q') stop();
    };
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.on('data', onKey);
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    stdout.write('\x1b[?1049h\x1b[?25l');
    try {
      while (!signal.aborted) {
        await show();
        await sleep(3000, undefined, { signal });
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      stdout.write('\x1b[?25h\x1b[?1049l');
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      stdin.off('data', onKey);
      stdin.setRawMode(wasRaw);
      stdin.pause();
    }
  };
};

export default action;
