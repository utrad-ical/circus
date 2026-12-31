import type { PartialVolumeDescriptor } from '@utrad-ical/circus-api-schema';
import { stripVTControlCharacters as plain, styleText } from 'node:util';
import type { CommandAction } from '../commands/CommandAction.ts';
import { formatDate } from './searchCommand.ts';

export const date = (value: string | null) => formatDate(value, true) || '—';

export const field = (key: string, value: string, width = 16) =>
  console.log(
    '  ' + styleText('cyan', plain(key).padEnd(width)) + (plain(value) || '—')
  );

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
    const response = await getFetch()(resource + '/' + encodeURIComponent(id));
    if (json || !isInputTTY || !process.stdout.isTTY) {
      console.log(await response.text());
      return;
    }
    summary((await response.json()) as T);
  };
