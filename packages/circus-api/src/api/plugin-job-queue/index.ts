import { conflict, httpError } from '../../middleware/errorHandler.ts';
import status from 'http-status';
import type {
  CircusContext,
  Deps,
  RouteMiddleware
} from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';

const first = (param: string | string[] | undefined) =>
  Array.isArray(param) ? param[0] : param;

const positiveInt = (
  ctx: CircusContext,
  param: string | string[] | undefined,
  defaultValue: number
) => {
  const value = first(param);
  if (value === undefined) return defaultValue;
  if (!/^[1-9]\d*$/.test(value))
    throw httpError(status.BAD_REQUEST, `Invalid number: ${value}`);
  return Number(value);
};

export function withWaitingReason<
  T extends { status: string; pluginId: string }
>(job: T, manager: Deps['jobManager']) {
  const reason =
    job.status === 'in_queue' && manager.waitingReason(job.pluginId);
  return reason ? { ...job, waitingReason: reason } : job;
}

export const cancelJob = async (
  jobManager: Deps['jobManager'],
  jobId: string,
  kill = false
) => {
  const result = await jobManager.cancel(jobId, kill);
  if (result === 'requiresKill')
    throw conflict('JOB_ALREADY_STARTED', 'This job has already started.');
  if (result === 'unavailable')
    throw httpError(422, 'This job cannot be cancelled.');
};

const states = ['wait', 'processing', 'all'];

/**
 * Returns a page of the jobs in the queue, in the order of the queue.
 * With `userEmail`, only the jobs of that user are included.
 */
export const listQueuedJobs = async (
  { models, jobManager }: Pick<Deps, 'models' | 'jobManager'>,
  ctx: CircusContext,
  userEmail?: string
) => {
  const query = ctx.var.query;
  const limit = positiveInt(ctx, query.limit, 20);
  const page = positiveInt(ctx, query.page, 1);
  const state = first(query.state);
  if (state !== undefined && !states.includes(state))
    throw httpError(status.BAD_REQUEST, `Invalid state: ${state}`);

  const filter = {
    status:
      state === 'processing'
        ? 'processing'
        : state === 'wait'
          ? 'in_queue'
          : { $in: ['in_queue', 'processing'] },
    priority: { $exists: true },
    ...(userEmail ? { userEmail } : {})
  };
  const cursor = models.pluginJob.findAsCursor(filter, {
    sort: { priority: -1, createdAt: 1, _id: 1 },
    skip: limit * (page - 1),
    limit
  });
  const items = [];
  while (await cursor.hasNext()) {
    const job = await cursor.next();
    if (job) items.push(withWaitingReason(job, jobManager));
  }
  return { items, page, totalItems: await cursor.count() };
};

export const handleGet: RouteMiddleware<typeof routes.getQueue> = deps => {
  return async (ctx, json) => {
    return json(await listQueuedJobs(deps, ctx, ctx.var.user.userEmail));
  };
};
