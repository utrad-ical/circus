import { deleteQuery } from '../../schemas/deleteQuery.ts';
import { z } from 'zod';
import { searchQuery, listSearchQuery } from '../../schemas/searchQuery.ts';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { searchResultOf } from '../../schemas/derive.ts';
import {
  handleChangeDomain,
  handleDelete,
  handleGet,
  handleGetExportCsVolume,
  handleGetOrientation,
  handlePost,
  handlePostSingle,
  handleSearch
} from './index.ts';
import {
  seriesForUser,
  seriesExportCsVolumeQuery,
  seriesSearchResult,
  seriesImportQuery,
  seriesImportSummary,
  seriesOrientation
} from '@utrad-ical/circus-api-schema';

export const searchSeries = defineRoute({
  verb: 'get',
  path: '/series',
  query: searchQuery,
  description: 'Searches DICOM series in accessible domains.',
  response: searchResultOf(seriesSearchResult)
});

export const searchSeriesInMyList = defineRoute({
  verb: 'get',
  path: '/series/list/:myListId',
  query: listSearchQuery,
  description: 'Searches accessible DICOM series in the specified list.',
  response: searchResultOf(seriesSearchResult)
});

export const importSeries = defineRoute({
  verb: 'post',
  path: '/series/domain/:domain',
  query: seriesImportQuery,
  responseStatus: 201,
  description:
    'Uploads DICOM files or ZIP and tar.gz archives to a domain with Write permission. Send each file as a multipart part with a filename. The summary is also returned with 422 on import errors or 400 if all files were skipped.',
  expectedContentType: 'multipart/form-data',
  response: seriesImportSummary
});

export const importSeriesSingle = defineRoute({
  verb: 'post',
  path: '/series/domain/:domain/single',
  internal: true,
  description:
    'Same as `/series/domain/:domain`, with an empty 201 response for compatibility.',
  expectedContentType: 'multipart/form-data',
  response: seriesImportSummary.nullable()
});

export const exportCsVolume = defineRoute({
  verb: 'get',
  path: '/series/export-cs-volume',
  query: seriesExportCsVolumeQuery,
  responseContentTypes: ['application/gzip', 'application/zip'],
  description:
    'Downloads series as CAD input volumes with MHD headers, raw pixels and JSON metadata. Requires Download Volume for each series domain.'
});

export const getSeries = defineRoute({
  verb: 'get',
  path: '/series/:seriesUid',
  description: 'Returns information about the specified series.',
  response: seriesForUser
});

export const getSeriesOrientation = defineRoute({
  verb: 'get',
  path: '/series/:seriesUid/orientation',
  query: z.strictObject({
    start: z
      .int()
      .positive()
      .optional()
      .describe(
        'First instance number. Defaults to the lowest available number.'
      ),
    end: z
      .int()
      .positive()
      .optional()
      .describe(
        'Last instance number. Defaults to the highest available number.'
      )
  }),
  description: 'Determines the orientation of the selected range of images.',
  response: seriesOrientation
});

export const changeDomain = defineRoute({
  verb: 'patch',
  path: '/series/:seriesUid/domain',
  requiredGlobalPrivilege: 'manageServer',
  internal: true,
  request: z.strictObject({ domain: z.string().min(1) }),
  responseStatus: 204,
  description: 'Changes the domain of one series. Requires Manage Server.'
});

export const deleteSeries = defineRoute({
  verb: 'delete',
  path: '/series/:seriesUid',
  internal: true,
  query: deleteQuery,
  responseStatus: 204,
  description:
    'Deletes a series and its images. Requires Delete in its domain. Returns 409 for case or job references (SERIES_IN_CASE, SERIES_IN_JOB) or list membership (IN_MY_LIST). Only list membership can be overridden with force=1.'
});

export default defineRouteGroup({
  name: 'Series',
  description: 'Searches, imports and exports DICOM series.',
  routes: [
    route(searchSeries, handleSearch),
    route(searchSeriesInMyList, handleSearch),
    route(importSeries, handlePost),
    route(importSeriesSingle, handlePostSingle),
    route(exportCsVolume, handleGetExportCsVolume),
    route(getSeries, handleGet),
    route(getSeriesOrientation, handleGetOrientation),
    route(changeDomain, handleChangeDomain),
    route(deleteSeries, handleDelete)
  ]
});
