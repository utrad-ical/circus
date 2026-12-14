import { lstatSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RunnerPlugin } from '@utrad-ical/circus-api-schema/job-runner';
import { receiveInput, resultArchive } from './archive.ts';
import type { RunnerConfig, PluginConfig } from './config.ts';
import type { Engine } from './docker.ts';
import { openJournal } from './journal.ts';

export type Runner = Awaited<ReturnType<typeof createRunner>>;

export async function createRunner(config: RunnerConfig, engine: Engine) {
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
    await engine.cleanup();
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
    }
    await sweep();
    for (const options of config.plugins) {
      const plugin = await engine.inspect(options.image);
      if (plugins.has(plugin.pluginId))
        throw new Error('Duplicate image: ' + options.image);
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
    const { signal } = control;
    const timer = options.timeout
      ? setTimeout(() => control.abort('timeout'), options.timeout * 1000)
      : undefined;
    let code: number | null = null;
    let error: string | null = null;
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
      if (!signal.aborted) console.error('CAD execution failed', requestId, e);
      error = 'Could not run CAD';
    } finally {
      clearTimeout(timer);
    }
    await removeFiles(path.join(work(requestId), 'in')).catch(console.error);
    if (signal.reason === 'timeout') error = 'CAD execution timed out';
    const cancelled = signal.reason === 'cancel';
    journal.finish(
      requestId,
      cancelled ? 'cancelled' : error ? 'failed' : 'finished',
      code,
      cancelled ? null : error
    );
    active.delete(requestId);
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
    void run(id, pluginId, target.options, control).catch(console.error);
    return 'accepted';
  };

  return {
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
}
