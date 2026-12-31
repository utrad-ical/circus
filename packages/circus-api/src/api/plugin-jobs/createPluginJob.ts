import status from 'http-status';
import {
  inputFilterAt,
  matchesInput,
  seriesCountError
} from '@utrad-ical/circus-api-schema';
import { conflict, httpError } from '../../middleware/errorHandler.ts';
import { fetchAndLockAccessibleSeries } from '../../privilegeUtils.ts';
import type { ModelEntries, Models } from '../../interface.ts';
import type { AutoPvdSeriesEntry } from '../../utils/resolveAutoPvdOfSeries.ts';
import type { Deps, RouteMiddleware } from '../../typings/middlewares.ts';
import generateUniqueId from '../../utils/generateUniqueId.ts';
import resolveAutoPvdOfSeries from '../../utils/resolveAutoPvdOfSeries.ts';
import duplicateJobExists from '../duplicateJobExists.ts';
import type { postPluginJob } from './routes.ts';

export const prepareJobInputs = async (
  models: Models,
  plugin: ModelEntries['plugin'],
  series: AutoPvdSeriesEntry[],
  userPrivileges: { domains: string[] },
  seriesOrientationResolver: Deps['seriesOrientationResolver'],
  withLock = true
) => {
  const countError = seriesCountError(plugin.inputs, series.length);
  if (countError) throw httpError(422, countError);
  const resolvedSeries = await resolveAutoPvdOfSeries(
    series,
    models,
    userPrivileges,
    seriesOrientationResolver
  );

  const seriesData = await fetchAndLockAccessibleSeries(
    models,
    userPrivileges,
    resolvedSeries,
    withLock
  );
  for (const [index, item] of seriesData.entries()) {
    const filter = inputFilterAt(plugin.inputs, index);
    if (filter && !matchesInput(filter, item, item.partialVolumeDescriptor))
      throw httpError(
        422,
        'Series ' +
          (index + 1) +
          ' does not meet the input condition: ' +
          filter
      );
  }
  if (seriesData.slice(1).some(s => s.domain !== seriesData[0].domain)) {
    throw httpError(
      status.BAD_REQUEST,
      'All series must belong to the same domain.'
    );
  }

  return resolvedSeries;
};

export const enqueueJob = async (
  models: Models,
  jobManager: Pick<Deps['jobManager'], 'canRegister'>,
  {
    pluginId,
    series,
    priority,
    userEmail,
    autoRun
  }: Pick<
    ModelEntries['pluginJob'],
    'pluginId' | 'series' | 'priority' | 'userEmail' | 'autoRun'
  >
) => {
  const jobId = generateUniqueId();
  if (!jobManager.canRegister(pluginId))
    throw httpError(
      status.UNPROCESSABLE_ENTITY,
      'No configured runner provides this plug-in.'
    );
  await models.pluginJob.insert({
    jobId,
    pluginId,
    series,
    userEmail,
    ...(autoRun && { autoRun }),
    status: 'in_queue',
    priority: priority ?? 0,
    errorMessage: null,
    results: null,
    startedAt: null,
    feedbacks: [],
    finishedAt: null
  });
  return jobId;
};

const createPluginJob: RouteMiddleware<typeof postPluginJob> = ({
  transactionManager,
  jobManager,
  seriesOrientationResolver
}) => {
  return async (ctx, json) => {
    const { priority, pluginId, series, force } = ctx.req.valid('json');
    const { user, userPrivileges } = ctx.var;
    const canExecute = userPrivileges.accessiblePlugins.some(
      p => p.pluginId === pluginId && p.roles.includes('executePlugin')
    );
    if (!canExecute) {
      throw httpError(
        status.FORBIDDEN,
        'You do not have "executePlugin" privilege of this plugin.'
      );
    }
    const jobId = await transactionManager.withTransaction(async models => {
      const plugin = await models.plugin.findByIdOrFail(pluginId);
      const resolvedSeries = await prepareJobInputs(
        models,
        plugin,
        series,
        userPrivileges,
        seriesOrientationResolver
      );
      const request = { pluginId, series: resolvedSeries };
      if ((await duplicateJobExists(models, request)) && !force) {
        throw conflict(
          'DUPLICATE_JOB',
          'There is a duplicate job that is already registered.'
        );
      }
      return enqueueJob(models, jobManager, {
        pluginId,
        series: resolvedSeries,
        priority,
        userEmail: user.userEmail
      });
    });
    return json({ jobId }, status.CREATED);
  };
};

export default createPluginJob;
