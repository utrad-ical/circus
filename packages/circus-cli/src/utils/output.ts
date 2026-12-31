import stringify from 'json-stringify-pretty-compact';
import { pipeline } from 'node:stream/promises';
import { styleText } from 'node:util';

export const styleMessage = (
  style: Parameters<typeof styleText>[0],
  message: string
) => styleText(style, message, { stream: process.stderr });

export const writeApiResponse = async (
  res: Response,
  pretty = process.stdout.isTTY
) => {
  if (!res.body) return;
  if (
    pretty &&
    res.headers.get('content-type')?.startsWith('application/json')
  ) {
    console.log(stringify(await res.json()));
    return;
  }
  // Keep piped and redirected data byte-for-byte.
  await pipeline(res.body, process.stdout, { end: false });
  if (process.stdout.isTTY) process.stdout.write('\n');
};
