import type {
  CaseExportMhdQuery,
  SeriesExportCsVolumeQuery
} from '@utrad-ical/circus-api-schema';
import { type Command, Option } from 'commander';
import { createTarDecoder } from 'modern-tar';
import { createWriteStream, promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';
import createSpinner from './createSpinner.ts';
import watchProgress from './watchProgress.ts';

export const addExportOptions = (command: Command) =>
  command
    .option('-o, --outdir <dir>', 'parent directory for exports (default: CWD)')
    .addOption(
      new Option('--tgz', 'save as .tar.gz instead of extracting').conflicts(
        'zip'
      )
    )
    .option('-z, --zip', 'save as .zip instead of extracting');

interface ExportOptions {
  outdir?: string;
  tgz?: boolean;
  zip?: boolean;
}

const checkName = (name: string, allowColon = false) => {
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    /[/\\\0]/.test(name) ||
    (!allowColon && name.includes(':'))
  )
    throw new Error(`Invalid export name: ${name}`);
};

const checkDestination = async (path: string) => {
  try {
    await fs.lstat(path);
  } catch (err: any) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  throw new Error(`Output already exists: ${path}`);
};

const saveArchive = async (source: string, output: string) => {
  try {
    await fs.link(source, output);
  } catch (err: any) {
    // Some removable drives and network shares do not support hard links.
    if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(err.code))
      throw err;
    await fs.copyFile(source, output, fs.constants.COPYFILE_EXCL);
  }
};

const extract = async (
  stream: ReadableStream<Uint8Array>,
  directory: string,
  prefix: string,
  nested: boolean
) => {
  const entries = stream
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(createTarDecoder({ strict: true }));
  let hasFiles = false;
  for await (const { header, body } of entries) {
    if (header.type !== 'file' || !header.name.startsWith(prefix))
      throw new Error(`Unexpected archive entry: ${header.name}`);
    const name = header.name.slice(prefix.length);
    const parts = name.split('/');
    if (!nested && parts.length !== 1)
      throw new Error(`Invalid export name: ${name}`);
    for (const part of parts)
      checkName(part, nested && process.platform !== 'win32');
    const dest = join(directory, ...parts);
    if (parts.length > 1) await fs.mkdir(dirname(dest), { recursive: true });
    await pipeline(body, createWriteStream(dest, { flags: 'wx' }));
    hasFiles = true;
  }
  if (!hasFiles) throw new Error('Empty export archive.');
};

export const exportVolume = async (
  fetch: AuthorizedFetch,
  options: ExportOptions,
  query: CaseExportMhdQuery | SeriesExportCsVolumeQuery
) => {
  const isCase = 'caseIds' in query;
  const id = isCase ? query.caseIds : query.series.split(':')[0];
  if (id.includes(',')) throw new Error(`Invalid export name: ${id}`);
  return exportArchive(fetch, options, {
    id,
    kind: isCase ? 'case' : 'series',
    endpoint: isCase ? 'cases/export-mhd' : 'series/export-cs-volume',
    params: new URLSearchParams(query)
  });
};

export const exportArchive = async (
  fetch: AuthorizedFetch,
  options: ExportOptions,
  source: {
    id: string;
    kind: 'job' | 'case' | 'series';
    endpoint: string;
    params: URLSearchParams;
  }
) => {
  const { id, kind, endpoint, params } = source;
  checkName(id);
  const outDir = options.outdir ?? process.cwd();
  const extension = options.zip ? '.zip' : options.tgz ? '.tar.gz' : '';
  const output = join(outDir, id + extension);
  await fs.mkdir(outDir, { recursive: true });
  await checkDestination(output);

  const staging = await fs.mkdtemp(join(outDir, '.export-'));
  const spinner = createSpinner(`Downloading ${id}...`, { hideInNonTTY: true });
  let detail = '';
  const watcher =
    kind === 'job'
      ? undefined
      : await watchProgress(fetch, event => {
          if (event.type !== 'progress') return;
          const percent = event.total
            ? Math.floor(((event.finished ?? 0) / event.total) * 100) + '% '
            : '';
          detail = ` | ${percent}${event.message}`;
        });
  try {
    params.set('compressionFormat', options.zip ? 'zip' : 'tgz');
    if (watcher?.progressId) params.set('progressId', watcher.progressId);
    const res = await fetch(`${endpoint}?${params}`, {
      expect: {
        status: 200,
        type: options.zip ? 'application/zip' : 'application/gzip'
      }
    });
    if (!res.body) throw new Error('Empty download response.');
    let received = 0;
    let lastUpdate = 0;
    const stream = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          received += chunk.length;
          const now = Date.now();
          if (now - lastUpdate >= 100) {
            lastUpdate = now;
            spinner.update(
              `Received: ${Math.round(received / 1024)} KiB${detail}`
            );
          }
          controller.enqueue(chunk);
        }
      })
    );
    const payload = join(staging, 'payload');
    if (extension) {
      await pipeline(stream, createWriteStream(payload));
      // An archive may have appeared while the download was in progress.
      await saveArchive(payload, output).catch(err => {
        if (err.code === 'EEXIST')
          throw new Error(`Output already exists: ${output}`, { cause: err });
        throw err;
      });
    } else {
      await fs.mkdir(payload);
      await extract(
        stream,
        payload,
        kind === 'series' ? '' : id + '/',
        kind === 'job'
      );
      await checkDestination(output);
      await fs.rename(payload, output);
    }
    spinner.stop(`Saved ${output}`);
  } catch (err) {
    spinner.stop(`Failed to download ${id}.`, true);
    throw err;
  } finally {
    watcher?.stop();
    try {
      await fs.rm(staging, { recursive: true, force: true });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `Warning: could not remove temporary directory ${staging}: ${reason}`
      );
    }
  }
};

export const exportEach = async (
  kind: 'case' | 'series' | 'job',
  ids: string[],
  skipOnError: boolean,
  download: (id: string) => Promise<void>
) => {
  let failed = 0;
  for (const [index, id] of ids.entries()) {
    if (ids.length > 1) console.error(`[${index + 1}/${ids.length}] ${id}`);
    try {
      await download(id);
    } catch (err) {
      if (!skipOnError) throw err;
      failed++;
      const reason = err instanceof Error ? err.message : String(err);
      console.error(`Failed to export ${kind} ${id}: ${reason}`);
    }
  }
  if (skipOnError) {
    const unit = kind === 'series' ? 'series' : kind + '(s)';
    console.error(`Exported ${ids.length - failed} ${unit}, ${failed} failed.`);
    if (failed) process.exitCode = 1;
  }
};
