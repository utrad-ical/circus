import type { Collection } from 'mongodb';
import type {
  Execution,
  ManagedJob
} from '@utrad-ical/circus-api-schema/job-manager';
import type { DicomVoxelDumper } from './createDicomVoxelDumper.ts';
import type { Logger } from '@utrad-ical/circus-lib';
import { jobFiles } from './jobFiles.ts';
import { JobError, Unavailable } from './runnerClient.ts';
import type { Pool } from './runnerPool.ts';

export type Processing = ManagedJob & { execution: Execution };
export interface Context {
  jobs: Collection<ManagedJob>;
  pool: Pool;
  pluginResultsPath: string;
  dicomVoxelDumper: DicomVoxelDumper;
  logger: Logger;
  graceMs: number;
}

export const uploading = (phase: Execution['phase']) =>
  phase === 'preparing' || phase === 'submitting';

export const holdsSlot = (phase: Execution['phase']) =>
  phase !== 'collectingLogs' &&
  phase !== 'retrieving' &&
  phase !== 'validating';

// One attempt to advance a claimed job. On transport failures, the next
// scheduler tick resumes from the same durable checkpoint as a restart.
export const execute = async (
  ctx: Context,
  job: Processing,
  signal: AbortSignal
) => {
  const { jobs, pool, graceMs, logger } = ctx;
  const { jobId, pluginId, execution } = job;
  const { requestId, runnerId } = execution;
  const owner = {
    jobId,
    status: 'processing' as const,
    'execution.requestId': requestId
  };
  const runner = pool.find(runnerId);
  const client = runner?.client;
  const files = await jobFiles(ctx.pluginResultsPath, jobId, requestId);
  const checkpoint = async (phase: Execution['phase']) => {
    signal.throwIfAborted();
    const now = new Date();
    const saved = await jobs.findOneAndUpdate(
      owner,
      {
        $set: {
          'execution.phase': phase,
          'execution.lastContactAt': now,
          updatedAt: now
        },
        $unset: { 'execution.unreachableSince': '' }
      },
      { returnDocument: 'after', projection: { execution: 1 } }
    );
    if (!saved?.execution) return false;
    Object.assign(execution, saved.execution);
    delete execution.unreachableSince;
    return true;
  };

  const recordContact = async () => {
    if (
      Date.now() - execution.lastContactAt.getTime() >=
      Math.min(5000, graceMs / 2)
    )
      await checkpoint(execution.phase);
  };

  const finish = async (
    status: 'finished' | 'failed' | 'cancelled',
    errorMessage: string | null,
    results: ManagedJob['results'] = null
  ) => {
    signal.throwIfAborted();
    await files.note(
      errorMessage ??
        (status === 'finished' ? 'Results saved' : 'Job cancelled')
    );
    const now = new Date();
    // A runner timeout or lost request is not proof that the CAD stopped.
    const terminal = files.cursor.terminal;
    const retryable =
      job.autoRun &&
      status === 'failed' &&
      !execution.cancelRequested &&
      terminal &&
      terminal.exitCode !== null;
    const saved = await jobs.updateOne(owner, {
      $set: {
        status,
        finishedAt: now,
        updatedAt: now,
        results,
        errorMessage,
        ...(retryable && { 'autoRun.retryable': true })
      },
      $unset: {
        'execution.unreachableSince': '',
        'execution.cancelRequested': ''
      }
    });
    if (!saved.matchedCount) return;
    await files
      .clear()
      .catch(() =>
        logger.warn({ jobId }, 'Could not remove result staging directory')
      );
    // Only acknowledge after the final log entry, files and database are saved.
    if (files.cursor.terminal && runner?.ready && client) {
      await client
        .acknowledge(requestId, signal)
        .catch(() =>
          logger.warn({ jobId, runnerId }, 'Could not acknowledge job storage')
        );
    }
  };

  const submit = async () => {
    if (!runner?.ready || !client) throw new Unavailable();
    if (execution.cancelRequested) return finish('cancelled', null);
    if (execution.phase === 'preparing' && !(await checkpoint('submitting')))
      return;
    if (execution.cancelRequested) return finish('cancelled', null);
    await files.note('Preparing and sending input to ' + runnerId);
    signal.throwIfAborted();
    const { stream } = ctx.dicomVoxelDumper.dump(job.series);
    const busy = await client.submit(
      requestId,
      pluginId,
      stream,
      signal,
      recordContact
    );
    if (busy) {
      runner.defer(busy.retryAfter);
      await files.note('Runner full, returning to queue');
      const requeued = await jobs.updateOne(
        { ...owner, 'execution.cancelRequested': { $ne: true } },
        {
          $set: { status: 'in_queue', startedAt: null, updatedAt: new Date() },
          $unset: { execution: '' }
        }
      );
      if (!requeued.matchedCount) await finish('cancelled', null);
      return;
    }
    if (!(await checkpoint('running'))) return;
    await files.note('CAD accepted');
    return true;
  };

  const track = async () => {
    if (execution.phase === 'preparing' && execution.cancelRequested)
      return finish('cancelled', null);
    if (!runner?.ready || !client) throw new Unavailable();
    if (execution.phase === 'preparing') {
      if (!(await submit())) return;
    } else if (execution.phase !== 'collectingLogs') {
      const state = await client.status(requestId, pluginId, signal);
      if (!state) {
        if (execution.phase !== 'submitting')
          throw new JobError('Runner lost an accepted execution');
        // An upload might still be in progress. Never switch runners or IDs.
        if (execution.cancelRequested)
          throw new Unavailable('Submission status unknown');
        if (!(await submit())) return;
      } else {
        // Status can confirm exit before the remaining log events are replayed.
        const phase =
          state.status === 'running' || state.status === 'cancelling'
            ? state.status
            : 'collectingLogs';
        if (!(await checkpoint(phase))) return;
      }
    }
    if (execution.cancelRequested && execution.phase === 'running') {
      if (!(await checkpoint('cancelling'))) return;
      await files.note('Requesting cancellation');
      await client.cancel(requestId, signal);
    }
    const event = await client.logs(
      requestId,
      files.cursor.after,
      signal,
      async event => {
        if (event) await files.append(event);
        await recordContact();
      }
    );
    return event;
  };

  const advance = async () => {
    if (holdsSlot(execution.phase) || execution.phase === 'collectingLogs') {
      const event = files.cursor.terminal ?? (await track());
      if (!event) return;
      if (event.type === 'cancelled') return finish('cancelled', null);
      if (event.type !== 'finished' || event.exitCode !== 0)
        throw new JobError(event.message ?? 'CAD execution failed');
      if (!(await checkpoint('retrieving'))) return;
    }
    if (execution.phase === 'retrieving') {
      if (!runner?.ready || !client) throw new Unavailable();
      await files.note('Receiving CAD results');
      await client.result(requestId, signal, body =>
        files.extract(body, recordContact)
      );
      if (!(await checkpoint('validating'))) return;
    }
    await files.note('Validating CAD results');
    const results = await files.publish();
    await finish('finished', null, results);
  };

  try {
    await advance();
  } catch (error) {
    if (signal.aborted) return;
    if (error instanceof Unavailable) {
      const now = new Date();
      if (now.getTime() - execution.lastContactAt.getTime() < graceMs) {
        if (!execution.unreachableSince) {
          await files.note('Runner connection interrupted, retrying');
          await jobs.updateOne(owner, {
            $set: { 'execution.unreachableSince': now, updatedAt: now }
          });
        }
        return;
      }
      return finish('failed', 'Lost contact with runner');
    }
    if (error instanceof JobError) return finish('failed', error.message);
    if (error instanceof Error && 'syscall' in error)
      return finish('failed', 'Could not store job files');
    throw error;
  }
};
