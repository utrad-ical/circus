import {
  jobManagerConfig,
  isRunnerReady,
  type Execution,
  type ManagedJob
} from '@utrad-ical/circus-api-schema/job-manager';
import { MongoError, type Db } from 'mongodb';
import generateUniqueId from '../utils/generateUniqueId.ts';
import {
  execute,
  holdsSlot,
  uploading,
  type Processing,
  type Context
} from './execute.ts';
import { Unavailable } from './runnerClient.ts';
import { createRunnerPool } from './runnerPool.ts';
import { jobFiles } from './jobFiles.ts';

type Dependencies = Pick<
  Context,
  'logger' | 'dicomVoxelDumper' | 'pluginResultsPath'
> & { db: Db };

export const createJobManager = (options: unknown, deps: Dependencies) => {
  const config = jobManagerConfig.parse(options);
  const jobs = deps.db.collection<ManagedJob>('pluginJobs');
  const pool = createRunnerPool(config.runners);
  const context = {
    ...deps,
    jobs,
    pool,
    graceMs: config.unreachableTimeoutSeconds * 1000
  };
  const shutdown = new AbortController();
  const active = new Map<
    string,
    { execution: Execution; interrupt: AbortController; done: Promise<void> }
  >();
  let nextProbe = 0;

  const launch = (job: Processing) => {
    const { jobId, execution } = job;
    const interrupt = new AbortController();
    const signal = AbortSignal.any([shutdown.signal, interrupt.signal]);
    const done = execute(context, job, signal)
      .catch(async error => {
        if (signal.aborted) return;
        deps.logger.error({ jobId }, 'Could not advance job');
        // A failed write to MongoDB may have committed. Re-read it next tick.
        if (error instanceof MongoError) return;
        const now = new Date();
        await jobs
          .updateOne(
            {
              jobId,
              status: 'processing',
              'execution.requestId': execution.requestId
            },
            {
              $set: {
                status: 'failed',
                errorMessage: 'Could not process job data',
                finishedAt: now,
                updatedAt: now
              }
            }
          )
          .catch(() =>
            deps.logger.error({ jobId }, 'Could not record job failure')
          );
      })
      .finally(() => active.delete(jobId));
    active.set(jobId, { execution, interrupt, done });
  };

  const refresh = async () => {
    // Load persisted exclusions before the first scheduling decision. The
    // single API process updates the pool on every subsequent admin edit.
    if (!nextProbe) {
      const definitions = deps.db.collection<{
        pluginId: string;
        disabledRunnerIds: string[];
      }>('pluginDefinitions');
      for await (const plugin of definitions.find(
        { disabledRunnerIds: { $exists: true } },
        { projection: { pluginId: 1, disabledRunnerIds: 1 } }
      ))
        pool.setDisabledRunners(plugin.pluginId, plugin.disabledRunnerIds);
    }
    await pool.refresh(shutdown.signal);
    nextProbe = Date.now() + config.healthIntervalSeconds * 1000;
  };

  let used = new Map<string, string[]>();
  let uploads = 0;
  const cycle = async () => {
    if (Date.now() >= nextProbe) await refresh();
    if (shutdown.signal.aborted) return;
    // Reserve every in-flight execution before considering the waiting queue.
    // A worker can finish between the database read and its resolution.
    const inProgress = new Set(active.keys());
    const processing = await jobs
      .find({ status: 'processing', execution: { $exists: true } })
      .toArray();
    used = new Map();
    uploads = 0;
    const reserve = (id: string, jobId: string) => {
      const ids = used.get(id);
      if (ids) ids.push(jobId);
      else used.set(id, [jobId]);
    };
    for (const job of processing) {
      const execution = job.execution!;
      if (holdsSlot(execution.phase)) reserve(execution.runnerId, job.jobId);
      if (uploading(execution.phase) && inProgress.has(job.jobId)) uploads++;
    }
    for (const job of processing) {
      if (inProgress.has(job.jobId)) continue;
      const execution = job.execution!;
      if (
        uploading(execution.phase) &&
        !execution.cancelRequested &&
        pool.find(execution.runnerId)?.ready
      ) {
        if (uploads >= config.maxConcurrentUploads) continue;
        uploads++;
      }
      launch({ ...job, execution });
    }

    while (!shutdown.signal.aborted && uploads < config.maxConcurrentUploads) {
      const available = pool.available(used);
      const images = available.flatMap(r => r.enabledIds());
      if (!images.length) return;
      const waiting = {
        // Only jobs registered through the new queue have a priority.
        status: 'in_queue' as const,
        priority: { $exists: true },
        pluginId: { $in: images }
      };
      const next = await jobs.findOne(waiting, {
        sort: { priority: -1, createdAt: 1, _id: 1 },
        projection: { pluginId: 1, jobId: 1, priority: 1 }
      });
      if (!next || shutdown.signal.aborted || active.has(next.jobId)) return;
      const runner = pool.available(used).find(r => r.canRun(next.pluginId));
      if (!runner) continue;
      const now = new Date();
      const execution: Execution = {
        runnerId: runner.client.id,
        requestId: generateUniqueId(),
        lastContactAt: now,
        phase: 'preparing'
      };
      const job = await jobs.findOneAndUpdate(
        { _id: next._id, status: 'in_queue', priority: next.priority },
        {
          $set: {
            status: 'processing',
            execution,
            startedAt: now,
            updatedAt: now
          }
        },
        { returnDocument: 'after' }
      );
      if (!job) continue;
      uploads++;
      reserve(execution.runnerId, job.jobId);
      launch({ ...job, execution });
    }
  };

  let pending: Promise<void> | undefined;
  const tick = () =>
    (pending ??= cycle().finally(() => {
      pending = undefined;
    }));
  let timer: NodeJS.Timeout | undefined;
  return {
    tick,
    refresh,
    async start() {
      if (timer || shutdown.signal.aborted) return;
      await tick();
      if (shutdown.signal.aborted) return;
      timer ??= setInterval(() => {
        void tick().catch(() => deps.logger.error('Job scheduling failed'));
      }, 1000);
    },
    async stop() {
      clearInterval(timer);
      shutdown.abort();
      await pending;
      await Promise.all([...active.values()].map(a => a.done));
    },
    setDisabledRunners: pool.setDisabledRunners,
    runners: () =>
      pool.snapshots().map(runner => ({
        ...runner,
        slotJobIds: used.get(runner.id) ?? []
      })),
    async loadPlugin(
      pluginId: string,
      extract: (body: ReadableStream<Uint8Array>) => Promise<void>
    ) {
      let lastError: Unavailable | undefined;
      for (const runner of pool.snapshots()) {
        if (!isRunnerReady(runner.status)) continue;
        const candidate = runner.plugins.find(p => p.pluginId === pluginId);
        if (!candidate) continue;
        const client = pool.find(runner.id)!.client;
        try {
          await client.displays(pluginId, shutdown.signal, extract);
          return candidate.manifest;
        } catch (error) {
          if (!(error instanceof Unavailable)) throw error;
          lastError = error;
        }
      }
      if (lastError) throw lastError;
      return null;
    },
    canRegister: (pluginId: string) =>
      pool.availability(pluginId) !== 'missing',
    waitingReason(pluginId: string) {
      const availability = pool.availability(pluginId);
      if (availability !== 'available') return availability;
      if (!pool.available(used).some(r => r.canRun(pluginId))) return 'full';
      return uploads >= config.maxConcurrentUploads ? 'uploadLimit' : null;
    },
    async changePriority(jobId: string, priority: number) {
      const result = await jobs.updateOne(
        { jobId, status: 'in_queue', priority: { $exists: true } },
        { $set: { priority, updatedAt: new Date() } }
      );
      return result.matchedCount === 1;
    },
    async cancel(jobId: string) {
      const now = new Date();
      const queued = await jobs.updateOne(
        { jobId, status: 'in_queue' },
        {
          $set: { status: 'cancelled', finishedAt: now, updatedAt: now }
        }
      );
      if (queued.matchedCount) return true;
      const requested = await jobs.updateOne(
        {
          jobId,
          status: 'processing',
          'execution.phase': {
            $in: ['preparing', 'submitting', 'running', 'cancelling']
          }
        },
        { $set: { 'execution.cancelRequested': true, updatedAt: now } }
      );
      const task = active.get(jobId);
      // Let an in-flight POST resolve. Interrupt only the log subscription.
      if (requested.matchedCount && task?.execution.phase === 'running')
        task.interrupt.abort();
      return !!requested.matchedCount;
    },
    async abandon(jobId: string) {
      const now = new Date();
      const errorMessage =
        'Tracking stopped by administrator. CAD may still be running.';
      const job = await jobs.findOneAndUpdate(
        {
          jobId,
          status: 'processing',
          'execution.unreachableSince': { $exists: true }
        },
        {
          $set: {
            status: 'failed',
            finishedAt: now,
            updatedAt: now,
            errorMessage
          }
        }
      );
      if (!job?.execution) return false;
      const task = active.get(jobId);
      task?.interrupt.abort();
      await task?.done;
      const files = await jobFiles(
        deps.pluginResultsPath,
        jobId,
        job.execution.requestId
      );
      await files.note(errorMessage);
      await files.clear();
      return true;
    }
  };
};
