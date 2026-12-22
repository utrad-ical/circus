import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createTarDecoder } from 'modern-tar';
import { MongoError } from 'mongodb';
import {
  jobLogEntry,
  resultsSchema,
  type JobLogEntry
} from '@utrad-ical/circus-api-schema/job-manager';
import {
  requestId,
  type RunnerEvent
} from '@utrad-ical/circus-api-schema/job-runner';
import { JobError, Unavailable } from './runnerClient.ts';

const logName = 'job-log.jsonl';

// The last complete line on disk is authoritative, including after a crash
// between receiving an SSE event and updating MongoDB.
const resumeLog = async (file: string) => {
  let after = 0;
  let terminal: Extract<RunnerEvent, { exitCode: number | null }> | undefined;
  let length = 0;
  let partial = '';
  for await (const chunk of createReadStream(file, { encoding: 'utf8' })) {
    const lines = (partial + chunk).split('\n');
    partial = lines.pop()!;
    for (const line of lines) {
      const event = jobLogEntry.parse(JSON.parse(line));
      length += Buffer.byteLength(line) + 1;
      if (event.type === 'manager') continue;
      after = event.id;
      if ('exitCode' in event) terminal = event;
    }
  }
  if (partial) await fs.truncate(file, length);
  return { after, terminal };
};

export const extractArchive = async (
  body: ReadableStream<Uint8Array>,
  dir: string,
  onProgress?: () => Promise<void>,
  displays = false
) => {
  // Strict decoding detects broken entries, but EOF between two entries
  // also needs to be distinguished from the two zero blocks at the end.
  let size = 0;
  let zeros = 0;
  let minimum = 1024;
  const measured = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        if (chunk.length) await onProgress?.();
        size += chunk.length;
        let index = chunk.length - 1;
        while (index >= 0 && chunk[index] === 0) index--;
        zeros = index < 0 ? zeros + chunk.length : chunk.length - index - 1;
        controller.enqueue(chunk);
      }
    })
  );
  try {
    for await (const { header, body: file } of measured.pipeThrough(
      createTarDecoder({ strict: true })
    )) {
      const directory = header.type === 'directory';
      const name = directory ? header.name.replace(/\/$/, '') : header.name;
      // Docker's /displays/. archive can include a leading ./ directory.
      if (displays && directory && name === '.' && !header.size) continue;
      const parts = (displays ? name.replace(/^\.\//, '') : name).split('/');
      if (
        (!directory && header.type !== 'file') ||
        (directory && header.size !== 0) ||
        !Number.isSafeInteger(header.size) ||
        header.size < 0 ||
        name.includes('\\') ||
        name.includes('\0') ||
        /^[a-z]:/i.test(name) ||
        parts.some(p => !p || p === '.' || p === '..') ||
        parts[0] === logName ||
        parts[0] === 'plugin-log.txt'
      )
        throw new JobError('Invalid CAD result entry');
      minimum += 512 + Math.ceil(header.size / 512) * 512;
      const dest = path.join(dir, ...parts);
      await fs.mkdir(directory ? dest : path.dirname(dest), {
        recursive: true
      });
      if (!directory)
        await pipeline(file, createWriteStream(dest, { flags: 'wx' }));
    }
  } catch (error) {
    if (error instanceof MongoError) throw error;
    if (
      error instanceof TypeError ||
      (error instanceof Error && /archive is truncated/.test(error.message))
    )
      throw new Unavailable('Interrupted result transfer');
    throw new JobError('Could not extract CAD result');
  }
  if (size < minimum || size % 512 || zeros < 1024)
    throw new Unavailable('Truncated result archive');
};

export const jobFiles = async (base: string, jobId: string, id: string) => {
  const dir = path.join(base, requestId.parse(jobId));
  const staging = path.join(base, '.incoming-' + requestId.parse(id));
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, logName);
  await fs.appendFile(file, '');
  const cursor = await resumeLog(file);
  const append = async (entry: JobLogEntry) => {
    await fs.appendFile(file, JSON.stringify(entry) + '\n');
    if (entry.type !== 'manager') cursor.after = entry.id;
    if ('exitCode' in entry) cursor.terminal = entry;
  };
  const clear = () => fs.rm(staging, { recursive: true, force: true });
  return {
    cursor,
    append,
    clear,
    note: (message: string) =>
      append({ type: 'manager', timestamp: new Date().toISOString(), message }),
    async extract(
      body: ReadableStream<Uint8Array>,
      onProgress?: () => Promise<void>
    ) {
      await clear();
      await fs.mkdir(staging, { mode: 0o700 });
      await extractArchive(body, staging, onProgress);
      if (
        !(
          await fs.stat(path.join(staging, 'results.json')).catch(() => null)
        )?.isFile()
      )
        throw new JobError('Missing results.json');
    },
    async publish() {
      // A restart during publication can resume with just the remaining
      // top-level entries. Keep results.json as the last file moved.
      const pending = await fs.readdir(staging);
      const main = 'results.json';
      const source = pending.includes(main) ? staging : dir;
      let results: Record<string, unknown>;
      try {
        results = JSON.parse(
          await fs.readFile(path.join(source, main), 'utf8')
        );
        resultsSchema.parse(results);
      } catch {
        throw new JobError('Missing or invalid results.json');
      }
      for (const name of pending.filter(name => name !== main))
        await fs.rename(path.join(staging, name), path.join(dir, name));
      if (source === staging)
        await fs.rename(path.join(staging, main), path.join(dir, main));
      return results;
    }
  };
};
