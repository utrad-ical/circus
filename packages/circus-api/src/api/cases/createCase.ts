import { assertCaseTags } from '../../case/assertCaseTags.ts';
import status from 'http-status';
import { httpError } from '../../middleware/errorHandler.ts';
import { fetchAndLockAccessibleSeries } from '../../privilegeUtils.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import generateUniqueId from '../../utils/generateUniqueId.ts';
import resolveAutoPvdOfSeries from '../../utils/resolveAutoPvdOfSeries.ts';
import type { postCase } from './routes.ts';

const createCase: RouteMiddleware<typeof postCase> = ({
  transactionManager,
  seriesOrientationResolver
}) => {
  return async (ctx, json) => {
    const body = ctx.req.valid('json');
    const { user, userPrivileges } = ctx.var;
    const caseId = await transactionManager.withTransaction(async models => {
      const project = await models.project.findByIdOrFail(body.projectId);
      const canModerate = userPrivileges.accessibleProjects.some(
        p => p.roles.includes('moderate') && p.projectId === project.projectId
      );
      if (!canModerate) {
        throw httpError(
          status.FORBIDDEN,
          'You need Moderate permission to create cases in this project.'
        );
      }

      assertCaseTags(project, body.tags);
      const series = await resolveAutoPvdOfSeries(
        body.series,
        models,
        userPrivileges,
        seriesOrientationResolver
      );
      const caseId = generateUniqueId();
      const seriesData = await fetchAndLockAccessibleSeries(
        models,
        userPrivileges,
        series
      );
      if (seriesData.slice(1).some(s => s.domain !== seriesData[0].domain)) {
        throw httpError(
          status.BAD_REQUEST,
          'All series must belong to the same domain.'
        );
      }

      const revision = {
        creator: user.userEmail,
        date: new Date(),
        description: 'Created new case.',
        attributes: {},
        status: project.revisionStatus.enabled ? 'draft' : null,
        series: seriesData.map(s => ({
          seriesUid: s.seriesUid,
          partialVolumeDescriptor: s.partialVolumeDescriptor,
          labels: []
        }))
      };
      await models.clinicalCase.insert({
        caseId,
        projectId: project.projectId,
        tags: body.tags,
        latestRevision: revision,
        revisions: [revision],
        domains: [seriesData[0].domain]
      });
      return caseId;
    });
    return json({ caseId }, status.CREATED);
  };
};

export default createCase;
