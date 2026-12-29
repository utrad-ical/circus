import { attachMyListIds } from '../../mylist/attachMyListIds.ts';
import { httpError } from '../../middleware/errorHandler.ts';
import status from 'http-status';
import {
  assertCaseDomainAccess,
  assertVolumeDownload,
  getAccessibleSeriesDomains
} from '../../privilegeUtils.ts';
import loadMyList from '../../mylist/loadMyList.ts';
import type { PreparedExport } from '../../case/createMhdPacker.ts';
import { ValidationError } from '../../createValidator.ts';
import {
  caseExportMhdQuery,
  clinicalCaseDoc,
  sameSeriesConfiguration,
  seriesDoc
} from '@utrad-ical/circus-api-schema';
import { dateField } from '@utrad-ical/circus-api-schema/formats';
import checkRevisionAttributes from '../../case/checkRevisionAttributes.ts';
import type {
  CircusContext,
  RouteMiddleware
} from '../../typings/middlewares.ts';
import type * as routes from './routes.ts';
import { z } from 'zod';
import { fieldsOf, mongoFilter } from '../../schemas/mongoFilter.ts';
import {
  extractFilter,
  isPatientInfoInFilter,
  performAggregationSearch
} from '../performSearch.ts';

/**
 * Removes the patient info joined in a search result
 * unless the user can and wants to see it.
 */
const maskPatientInfo = (ctx: CircusContext) => {
  const show =
    ctx.var.userPrivileges.globalPrivileges.includes('personalInfoView') &&
    ctx.var.user.preferences.personalInfoView;
  return <T extends { patientInfo?: unknown }>(caseData: T) => {
    if (show && caseData.patientInfo !== null) return caseData;
    const { patientInfo, ...rest } = caseData;
    return rest;
  };
};

export const handleGet: RouteMiddleware<typeof routes.getCase> = () => {
  return async (ctx, json) => {
    const { latestRevision, ...aCase } = ctx.var.clinicalCase; // Redundant data
    return json(aCase);
  };
};

export const handlePostRevision: RouteMiddleware<
  typeof routes.postRevision
> = ({ transactionManager, blobStorage }) => {
  return async ctx => {
    const input = ctx.req.valid('json');
    const { enabled, options } = ctx.var.project.revisionStatus;
    const { status: revisionStatus = enabled ? 'draft' : null } = input;
    if (enabled && (!revisionStatus || !options.includes(revisionStatus)))
      throw httpError(
        400,
        'Select a revision status enabled for this project.'
      );
    if (!enabled && revisionStatus !== null)
      throw httpError(400, 'Revision status is disabled for this project.');

    const { allowedLabelTypes } = ctx.var.project;
    if (allowedLabelTypes) {
      for (const [index, series] of input.series.entries()) {
        const invalid = series.labels.find(
          label => !allowedLabelTypes.some(type => type === label.type)
        );
        if (invalid)
          throw httpError(
            400,
            `Series #${index}: this project does not allow ${invalid.type} labels.`
          );
      }
    }
    const issues = checkRevisionAttributes(ctx.var.project, input);
    if (issues.length) {
      const err = new ValidationError(issues);
      err.phase = 'request';
      throw err;
    }

    const blobIds = input.series.flatMap(s =>
      s.labels.flatMap(l =>
        l.type === 'voxel' && l.data.voxels !== null ? [l.data.voxels] : []
      )
    );
    const missingBlobIds = (
      await Promise.all(
        blobIds.map(async id => (!(await blobStorage.exists(id)) ? id : null))
      )
    ).filter(id => id !== null);
    if (missingBlobIds.length) {
      throw httpError(
        status.BAD_REQUEST,
        `Some voxel data are missing (${missingBlobIds.join(
          ', '
        )}). Store them first.`
      );
    }

    const rev = {
      ...input,
      status: revisionStatus,
      date: new Date(),
      creator: ctx.var.user.userEmail
    };

    // A concurrent save can change which series an editor is allowed to keep.
    await transactionManager.withTransaction(async models => {
      const aCase = await models.clinicalCase.findByIdOrFail(
        ctx.var.clinicalCase.caseId
      );
      // Serialize new references with concurrent series moves and deletions.
      const current = new Set(
        aCase.latestRevision.series.map(s => s.seriesUid)
      );
      for (const uid of new Set(rev.series.map(s => s.seriesUid))) {
        if (!current.has(uid))
          await models.series.findById(uid, { withLock: true });
      }
      const domains = await getAccessibleSeriesDomains(
        models,
        ctx.var.userPrivileges,
        rev.series
      );
      if (domains.some(domain => !aCase.domains.includes(domain)))
        throw httpError(
          status.BAD_REQUEST,
          'All series must belong to the original domain of the case.'
        );

      if (!sameSeriesConfiguration(aCase.latestRevision.series, rev.series)) {
        if (aCase.domains.length > 1)
          throw httpError(
            status.BAD_REQUEST,
            'Cannot change the series of a case that spans multiple domains.'
          );
        const project = ctx.var.userPrivileges.accessibleProjects.find(
          p => p.projectId === aCase.projectId
        );
        if (!project?.roles.includes('moderate'))
          throw httpError(
            status.FORBIDDEN,
            'You need Moderate permission to change the series of a case.'
          );
      }
      await models.clinicalCase.modifyOne(aCase.caseId, {
        latestRevision: rev,
        revisions: [...aCase.revisions, rev]
      });
    });
    return ctx.body(null, 201);
  };
};

const caseFilter = mongoFilter({
  ...fieldsOf(clinicalCaseDoc, [
    'projectId',
    'caseId',
    'tags',
    'latestRevision.status'
  ]),
  'revisions.series.seriesUid': seriesDoc.shape.seriesUid,
  ...fieldsOf(seriesDoc, [
    'patientInfo.patientId',
    'patientInfo.patientName',
    'patientInfo.age',
    'patientInfo.sex'
  ]),
  createdAt: dateField(),
  updatedAt: dateField()
});

export const handleSearch: RouteMiddleware<
  typeof routes.searchCases | typeof routes.searchCasesInMyList
> = ({ models }) => {
  return async (ctx, json) => {
    const customFilter = extractFilter(ctx, caseFilter);

    const canViewPersonalInfo =
      ctx.var.userPrivileges.globalPrivileges.includes('personalInfoView');

    if (!canViewPersonalInfo && isPatientInfoInFilter(customFilter))
      throw httpError(
        status.BAD_REQUEST,
        'You cannot search using patient information.'
      );

    const accessibleProjectIds = ctx.var.userPrivileges.accessibleProjects
      .filter(p => p.roles.includes('read'))
      .map(p => p.projectId);

    const canViewPersonalInfoProjectIds =
      ctx.var.userPrivileges.accessibleProjects
        .filter(
          p => p.roles.includes('read') && p.roles.includes('viewPersonalInfo')
        )
        .map(p => p.projectId);

    const myListId = ctx.req.param('myListId');
    if (myListId) {
      const { list, readable } = await loadMyList(ctx, models, myListId);
      if (!readable)
        throw httpError(
          status.FORBIDDEN,
          'You cannot read the items of this my list.'
        );
      if (list.resourceType !== 'clinicalCases')
        throw httpError(status.BAD_REQUEST, 'This my list is not for cases');
    }

    const baseStage: object[] = [
      {
        $match: {
          projectId: { $in: accessibleProjectIds },
          'domains.0': { $exists: true },
          $expr: {
            $setIsSubset: [
              { $ifNull: ['$domains', []] },
              { $literal: ctx.var.userPrivileges.domains }
            ]
          }
        }
      },
      {
        $lookup: {
          from: 'series',
          localField: 'revisions.series.seriesUid',
          foreignField: 'seriesUid',
          as: 'seriesDetail'
        }
      },
      { $unwind: { path: '$seriesDetail', includeArrayIndex: 'volId' } },
      { $match: { volId: 0 } },
      {
        $addFields: {
          patientInfo: {
            $cond: [
              { $in: ['$projectId', canViewPersonalInfoProjectIds] },
              '$seriesDetail.patientInfo',
              null
            ]
          }
        }
      }
    ];

    const searchByMyListStage: object[] = [
      { $match: { myListId } },
      { $unwind: { path: '$items' } },
      {
        $lookup: {
          from: 'clinicalCases',
          localField: 'items.resourceId',
          foreignField: 'caseId',
          as: 'caseDetail'
        }
      },
      {
        $replaceWith: {
          $mergeObjects: [
            { $arrayElemAt: ['$caseDetail', 0] },
            { addedToListAt: '$items.createdAt' }
          ]
        }
      }
    ];

    const lookupStages = myListId
      ? [...searchByMyListStage, ...baseStage]
      : baseStage;
    const startModel = myListId ? models.myList : models.clinicalCase;

    const defaultSort = myListId ? { addedToListAt: -1 } : { createdAt: -1 };

    const result = await performAggregationSearch(
      startModel,
      customFilter,
      ctx,
      lookupStages,
      [
        {
          $project: {
            _id: false,
            revisions: false,
            seriesDetail: false,
            volId: false,
            addedToListAt: false
          }
        }
      ],
      { defaultSort, transform: maskPatientInfo(ctx) }
    );
    await attachMyListIds(
      models,
      ctx.var.user.userEmail,
      'clinicalCases',
      result.items
    );
    return json(result);
  };
};

export const handleGetExportMhd: RouteMiddleware<typeof routes.exportMhd> = ({
  mhdPacker,
  progressManager,
  validator
}) => {
  return async ctx => {
    // Errors before the download, including invalid queries,
    // are also shown in the progress
    const { progressId } = ctx.var.query;
    const reporter =
      typeof progressId === 'string'
        ? progressManager.claim(progressId, ctx.var.user.userEmail)
        : undefined;
    let query: any;
    let prepared: PreparedExport;
    try {
      try {
        query = await validator.validate(
          caseExportMhdQuery,
          ctx.var.query,
          'decode'
        );
      } catch (err: any) {
        err.phase = 'request';
        throw err;
      }
      const caseIds: string[] = Array.from(new Set(query.caseIds));
      prepared = await mhdPacker.prepare(
        caseIds.map(caseId => ({ caseId, revisionIndex: query.revisionIndex })),
        !!query.fullOriginalVolume,
        {
          checkDomain: domain =>
            assertVolumeDownload(ctx.var.userPrivileges, domain),
          checkCase: caseData => {
            const project = ctx.var.userPrivileges.accessibleProjects.find(
              p => p.projectId === caseData.projectId
            );
            if (!project?.roles.includes('read'))
              throw httpError(
                status.FORBIDDEN,
                'You do not have enough read privilege for some cases.'
              );
            assertCaseDomainAccess(ctx.var.userPrivileges, caseData.domains);
          }
        }
      );
    } catch (err: any) {
      reporter?.fail(
        err.expose || err instanceof ValidationError
          ? err.message
          : 'An internal error occurred.'
      );
      throw err;
    }

    const stream = mhdPacker.pack(
      prepared,
      { ...query, fullOriginalVolume: !!query.fullOriginalVolume },
      reporter
    );
    const zip = query.compressionFormat === 'zip';
    return ctx.body(stream, 200, {
      'Content-Disposition': zip
        ? 'attachment; filename="case-export.zip"'
        : 'attachment; filename="case-export.tar.gz"',
      'Content-Type': zip ? 'application/zip' : 'application/gzip'
    });
  };
};

export const handlePutTags: RouteMiddleware<typeof routes.putTags> = ({
  models
}) => {
  return async ctx => {
    await models.clinicalCase.modifyOne(ctx.var.clinicalCase.caseId, {
      tags: ctx.req.valid('json')
    });
    return ctx.body(null, 204); // No Content
  };
};

export const handlePatchTags: RouteMiddleware<typeof routes.patchTags> = ({
  models
}) => {
  return async ctx => {
    const { operation, tags, caseIds } = ctx.req.valid('json');

    // first, ensure we have edit access to all cases
    const editableProjectIds = ctx.var.userPrivileges.accessibleProjects
      .filter(p => p.roles.includes('edit'))
      .map(p => p.projectId);
    const cases = await models.clinicalCase.aggregate([
      { $match: { caseId: { $in: caseIds } } },
      { $project: { projectId: 1, domains: 1 } }
    ]);
    if (cases.length !== new Set(caseIds).size)
      throw httpError(status.NOT_FOUND, 'Some case does not exist');
    if (cases.some(c => !editableProjectIds.includes(c.projectId)))
      throw httpError(
        status.FORBIDDEN,
        'You do not have edit access to some of the specified cases.'
      );
    for (const c of cases)
      assertCaseDomainAccess(ctx.var.userPrivileges, c.domains);
    const updateOp =
      operation === 'add'
        ? { $addToSet: { tags: { $each: tags } } }
        : operation === 'remove'
          ? { $pull: { tags: { $in: tags } } }
          : { $set: { tags: tags } };
    await models.clinicalCase.unsafe_updateMany(
      { caseId: { $in: caseIds } },
      updateOp
    );
    return ctx.body(null, 204);
  };
};

export const handleDelete: RouteMiddleware<typeof routes.deleteCase> = ({
  transactionManager
}) => {
  return async ctx => {
    const caseId = ctx.req.param().caseId;
    const urlQuery = ctx.var.query;
    if (urlQuery.force === '1') {
      await transactionManager.withTransaction(async models => {
        const targetMyLists = await models.myList.findAll({
          'items.resourceId': caseId
        });
        for (const targetMyList of targetMyLists) {
          const items = targetMyList.items.filter(i => i.resourceId !== caseId);
          await models.myList.modifyOne(targetMyList.myListId, { items });
        }
        await models.clinicalCase.deleteOne({ caseId });
      });
    } else {
      await transactionManager.withTransaction(async models => {
        const isInMyList = await models.myList
          .findAsCursor({ 'items.resourceId': caseId })
          .hasNext();
        if (isInMyList) {
          throw httpError(403, `This case is in someone's my list.`);
        }
        await models.clinicalCase.deleteOne({ caseId });
      });
    }
    return ctx.body(null, 204);
  };
};
