import { lstatSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RunnerPlugin } from '@utrad-ical/circus-api-schema/job-runner';
import { createNullLogger, type Logger } from '@utrad-ical/circus-lib';
import { receiveInput, resultArchive } from './archive.ts';
import type { RunnerConfig, PluginConfig } from './config.ts';
import type { Engine } from './docker.ts';
import { openJournal } from './journal.ts';

export type Runner = Awaited<ReturnType<typeof createRunner>>;

export const createRunner = async (
  config: RunnerConfig,
  engine: Engine,
  logger: Logger = createNullLogger()
) => {
  const root = path.join(config.workDir, config.id);
  const work = (id: string) => path.join(root, 'run-' + id);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const journal = openJournal(path.join(root, 'runner.sqlite'));
  const plugins = new Map<
    string,
    { plugin: RunnerPlugin; options: PluginConfig }
  >();
  const active = new Map<string, AbortController>();
  const deleting = new Set<string>();
  const removeFiles = (dir: string) =>
    fs.rm(dir, { recursive: true, force: true });

  const status = (id: string) =>
    deleting.has(id) ? undefined : journal.status(id);
  const discard = async (id: string) => {
    if (!status(id)?.finishedAt) return;
    deleting.add(id);
    try {
      await removeFiles(work(id));
      journal.retire(id);
    } finally {
      deleting.delete(id);
    }
  };
  const sweep = async (now = Date.now()) => {
    const expired = journal.expired(
      new Date(now - config.retentionSeconds * 1000)
    );
    for (const id of expired) await discard(id);
  };
  try {
    await engine.cleanup().catch(err => {
      logger.warn('Failed to clean up Docker containers during startup');
      throw err;
    });
    for (const id of journal.uploads()) {
      await removeFiles(work(id));
      journal.forgetUpload(id);
    }
    for (const id of journal.unfinished()) {
      await removeFiles(path.join(work(id), 'in'));
      journal.finish(
        id,
        'failed',
        null,
        'Job runner restarted during execution'
      );
      logger.warn(
        { requestId: id },
        'Marked interrupted execution as failed after restart'
      );
    }
    await sweep();
    for (const [pluginIndex, options] of config.plugins.entries()) {
      const plugin = await engine.inspect(options.image).catch(err => {
        logger.warn({ pluginIndex }, 'Failed to inspect configured CAD image');
        throw err;
      });
      if (plugins.has(plugin.pluginId)) {
        logger.warn(
          { pluginIndex, pluginId: plugin.pluginId },
          'Duplicate CAD image'
        );
        throw new Error('Duplicate image: ' + options.image);
      }
      plugins.set(plugin.pluginId, { plugin, options });
    }
  } catch (error) {
    journal.close();
    throw error;
  }

  const run = async (
    requestId: string,
    pluginId: string,
    options: PluginConfig,
    control: AbortController
  ) => {
    const log = logger.child({ requestId, pluginId });
    log.info('CAD execution started');
    const { signal } = control;
    const timer = options.timeout
      ? setTimeout(() => control.abort('timeout'), options.timeout * 1000)
      : undefined;
    let code: number | null = null;
    let error: string | null = null;
    let cause: unknown;
    try {
      code = await engine.run({
        requestId,
        pluginId,
        options,
        signal,
        write: (type, message) => journal.output(requestId, type, message)
      });
      if (code !== 0) error = `CAD exited with code ${code}`;
    } catch (e) {
      if (!signal.aborted) cause = e;
      error = 'Could not run CAD';
    } finally {
      clearTimeout(timer);
    }
    await removeFiles(path.join(work(requestId), 'in')).catch(err =>
      log.warn({ err }, 'Failed to remove CAD input files')
    );
    if (signal.reason === 'timeout') error = 'CAD execution timed out';
    const cancelled = signal.reason === 'cancel';
    const status = cancelled ? 'cancelled' : error ? 'failed' : 'finished';
    journal.finish(requestId, status, code, cancelled ? null : error);
    active.delete(requestId);
    if (error && !cancelled)
      log.error({ err: cause, exitCode: code, status }, error);
    else log.info({ status, exitCode: code }, 'CAD execution ended');
  };

  const submit = async (
    id: string,
    pluginId: string,
    body: ReadableStream<Uint8Array>
  ) => {
    const existing = journal.status(id);
    if (deleting.has(id) || journal.retired(id)) return 'retired';
    if (existing)
      return existing.pluginId === pluginId ? 'accepted' : 'conflict';
    if (active.has(id)) return 'conflict';
    const target = plugins.get(pluginId);
    if (!target) return 'unknown';
    if (config.maxConcurrency && active.size >= config.maxConcurrency)
      return 'busy';

    // Recovery may delete any directory recorded in uploads. Never claim an existing one.
    const dir = work(id);
    if (lstatSync(dir, { throwIfNoEntry: false })) return 'conflict';
    journal.upload(id);
    const control = new AbortController();
    active.set(id, control);
    let created = false;
    let accepted = false;
    try {
      await fs.mkdir(dir, { mode: 0o700 });
      created = true;
      const input = path.join(dir, 'in');
      await fs.mkdir(input);
      await fs.mkdir(path.join(dir, 'out'));
      try {
        await receiveInput(body, input);
      } catch (error) {
        if (error instanceof Error && 'syscall' in error) throw error;
        return 'invalid';
      }
      journal.start(id, pluginId);
      accepted = true;
    } finally {
      if (!accepted) {
        try {
          if (created) await removeFiles(dir);
          journal.forgetUpload(id);
        } finally {
          active.delete(id);
        }
      }
    }
    // Execution deliberately outlives the POST and any log subscribers.
    void run(id, pluginId, target.options, control).catch(err =>
      logger.error(
        { err, requestId: id, pluginId },
        'Failed to finalize CAD execution'
      )
    );
    return 'accepted';
  };

  return {
    logger,
    plugins,
    engine,
    config,
    submit,
    status,
    discard,
    sweep,
    running: () => active.size,
    events: journal.events,
    result: (id: string) => resultArchive(path.join(work(id), 'out')),
    cancel(id: string) {
      const control = active.get(id);
      if (control && journal.status(id) && !control.signal.aborted) {
        journal.cancelling(id);
        control.abort('cancel');
      }
    },
    close: journal.close
  };
};
