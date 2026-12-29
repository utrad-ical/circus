import { z } from 'zod';
import { searchQuery, listSearchQuery } from '../../schemas/searchQuery.ts';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { searchResultOf } from '../../schemas/derive.ts';
import createCase from './createCase.ts';
import {
  handleDelete,
  handleGet,
  handleGetExportMhd,
  handlePatchTags,
  handlePostRevision,
  handlePutTags,
  handleSearch
} from './index.ts';
import {
  caseCreated,
  caseExportMhdQuery,
  caseTags,
  caseTagsPatch,
  clinicalCaseCreate,
  caseDetail,
  caseSearchResult,
  revisionCreate
} from '@utrad-ical/circus-api-schema';

export const searchCases = defineRoute({
  verb: 'get',
  path: '/cases',
  query: searchQuery,
  description:
    'Searches cases in readable projects. Access to every domain used by any revision is required.',
  response: searchResultOf(caseSearchResult)
});

export const searchCasesInMyList = defineRoute({
  verb: 'get',
  path: '/cases/list/:myListId',
  query: listSearchQuery,
  description: 'Searches accessible cases in the specified list.',
  response: searchResultOf(caseSearchResult)
});

export const postCase = defineRoute({
  verb: 'post',
  path: '/cases',
  responseStatus: 201,
  description:
    'Creates a case with an initial revision. Requires Moderate permission on the project and input series from a single accessible domain.',
  request: clinicalCaseCreate,
  response: caseCreated
});

export const exportMhd = defineRoute({
  verb: 'get',
  path: '/cases/export-mhd',
  query: caseExportMhdQuery,
  responseContentTypes: ['application/gzip', 'application/zip'],
  description:
    'Downloads an archive of image volumes, labels and case metadata. Requires read access to each case and Download Volume for every domain used by the exported revision.'
});

export const getCase = defineRoute({
  verb: 'get',
  path: '/cases/:caseId',
  description: 'Returns the case with its full revision history.',
  requiredProjectPrivilege: 'read',
  response: caseDetail
});

export const postRevision = defineRoute({
  verb: 'post',
  path: '/cases/:caseId/revision',
  responseStatus: 201,
  description:
    'Requires Edit to save a revision. Changing the series, their order or image ranges also requires Moderate and is limited to the original domain.',
  requiredProjectPrivilege: 'edit',
  request: revisionCreate
});

export const putTags = defineRoute({
  verb: 'put',
  path: '/cases/:caseId/tags',
  responseStatus: 204,
  description:
    'Replaces the tags on this case without creating a revision. Requires Edit.',
  requiredProjectPrivilege: 'edit',
  request: caseTags
});

export const patchTags = defineRoute({
  verb: 'patch',
  path: '/cases/tags',
  responseStatus: 204,
  description:
    'Changes tags on multiple cases. Requires Edit permission on each project.',
  request: caseTagsPatch
});

export const deleteCase = defineRoute({
  verb: 'delete',
  path: '/cases/:caseId',
  query: z.strictObject({
    force: z
      .literal('1')
      .optional()
      .describe('Also remove the case from every list that contains it.')
  }),
  responseStatus: 204,
  description:
    'Deletes the case and all its revisions. Requires Moderate. By default, deletion fails if the case is in a list.',
  requiredProjectPrivilege: 'moderate'
});

export default defineRouteGroup({
  name: 'Cases',
  description: 'Manages CIRCUS DB cases.',
  routes: [
    route(searchCases, handleSearch),
    route(searchCasesInMyList, handleSearch),
    route(postCase, createCase),
    route(exportMhd, handleGetExportMhd),
    route(getCase, handleGet),
    route(postRevision, handlePostRevision),
    route(putTags, handlePutTags),
    route(patchTags, handlePatchTags),
    route(deleteCase, handleDelete)
  ]
});
