import { httpError } from '../../../middleware/errorHandler.ts';
import { cancelJob, listQueuedJobs } from '../../plugin-job-queue/index.ts';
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
    if ('priority' in patch) {
      if (!(await jobManager.changePriority(jobId, patch.priority)))
        throw httpError(422, 'Only waiting jobs can be reprioritized.');
    } else {
      await cancelJob(jobManager, jobId, patch.kill);
    }
    return ctx.body(null, 204);
  };
};
