import { httpError } from '../../../middleware/errorHandler.ts';
import { listQueuedJobs } from '../../plugin-job-queue/index.ts';
import type { RouteMiddleware } from '../../../typings/middlewares.ts';
import type * as routes from './routes.ts';

export const handleGet: RouteMiddleware<typeof routes.getQueue> = deps => {
  return async (ctx, json) => {
    return json(await listQueuedJobs(deps, ctx));
  };
};

export const handlePatch: RouteMiddleware<typeof routes.patchQueuedJob> = ({
  jobManager
}) => {
  return async ctx => {
    const { jobId } = ctx.req.param();
    const patch = ctx.req.valid('json');
    const changed =
      'priority' in patch
        ? await jobManager.changePriority(jobId, patch.priority)
        : 'abandon' in patch
          ? await jobManager.abandon(jobId)
          : await jobManager.cancel(jobId);
    if (!changed)
      throw httpError(
        422,
        'This operation is not available for the current job state.'
      );
    return ctx.body(null, 204);
  };
};
