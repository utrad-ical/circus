import { getJson } from './api.ts';
import type { PartialVolumeDescriptor } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters as plain, styleText } from 'node:util';
import type { CommandAction } from '../commands/CommandAction.ts';
import { formatDate } from './searchCommand.ts';

export const date = (value: string | null) => formatDate(value, true) || '—';

// Deletion previews go to stderr, while show prints the same summary to stdout.
export const summaryPrinter = (stream: NodeJS.WriteStream = process.stdout) => {
  const log = stream === process.stderr ? console.error : console.log;
  const style = (color: Parameters<typeof styleText>[0], text: string) =>
    styleText(color, text, { stream });
  const field = (key: string, value: string, width = 16) =>
    log('  ' + style('cyan', plain(key).padEnd(width)) + (plain(value) || '—'));
  return { log, style, field };
};

export const imageRange = (range: PartialVolumeDescriptor) =>
  range.start === range.end
    ? String(range.start)
    : `${range.start}–${range.end}` +
      (range.delta === 1 ? '' : ` (step ${range.delta})`);

export const showSummary =
  <T>(
    resource: 'cases' | 'series',
    summary: (item: T) => void
  ): CommandAction =>
  ({ getFetch, isInputTTY }) =>
  async (id: string, { json }: { json?: boolean }) => {
    const item = await getJson<T>(
      getFetch(),
      resource + '/' + encodeURIComponent(id)
    );
    if (json || !isInputTTY || !process.stdout.isTTY) {
      console.log(JSON.stringify(item));
      return;
    }
    summary(item);
  };
