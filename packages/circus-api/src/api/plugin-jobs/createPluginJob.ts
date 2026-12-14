import status from 'http-status';
import {
  inputFilterAt,
  matchesInput,
  seriesCountError
} from '@utrad-ical/circus-api-schema';
import { httpError } from '../../middleware/errorHandler.ts';
import { fetchAndLockAccessibleSeries } from '../../privilegeUtils.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import generateUniqueId from '../../utils/generateUniqueId.ts';
import resolveAutoPvdOfSeries from '../../utils/resolveAutoPvdOfSeries.ts';
import duplicateJobExists from '../duplicateJobExists.ts';
import type { postPluginJob } from './routes.ts';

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
      const countError = seriesCountError(plugin.inputs, series.length);
      if (countError) throw httpError(422, countError);
      const resolvedSeries = await resolveAutoPvdOfSeries(
        series,
        models,
        userPrivileges,
        seriesOrientationResolver
      );
      const request = { pluginId, series: resolvedSeries, force };
      const seriesData = await fetchAndLockAccessibleSeries(
        models,
        userPrivileges,
        resolvedSeries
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
      if ((await duplicateJobExists(models, request)) && !force) {
        throw httpError(
          status.BAD_REQUEST,
          'There is a duplicate job that is already registered.'
        );
      }
      if (seriesData.slice(1).some(s => s.domain !== seriesData[0].domain)) {
        throw httpError(
          status.BAD_REQUEST,
          'All series must belong to the same domain.'
        );
      }

      const jobId = generateUniqueId();
      if (!jobManager.canRegister(pluginId))
        throw httpError(
          status.UNPROCESSABLE_ENTITY,
          'No configured runner provides this plug-in.'
        );
      await models.pluginJob.insert({
        jobId,
        pluginId: plugin.pluginId,
        series: resolvedSeries,
        userEmail: user.userEmail,
        status: 'in_queue',
        priority: priority ?? 0,
        errorMessage: null,
        results: null,
        startedAt: null,
        feedbacks: [],
        finishedAt: null
      });
      return jobId;
    });
    return json({ jobId }, status.CREATED);
  };
};

export default createPluginJob;
