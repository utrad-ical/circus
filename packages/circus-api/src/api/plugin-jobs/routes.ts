import { searchQuery, listSearchQuery } from '../../schemas/searchQuery.ts';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { z } from 'zod';
import { searchResultOf } from '../../schemas/derive.ts';
import { handleExport, handleGetAttachmentList } from './export.ts';
import { handleLog } from './log.ts';
import createPluginJob from './createPluginJob.ts';
import {
  handleDeleteFeedback,
  handleGet,
  handleGetAttachment,
  handleGetFeedback,
  handlePatch,
  handlePostFeedback,
  handleSearch
} from './index.ts';
import {
  pluginJobCreate,
  pluginJobCreated,
  pluginJobExportQuery,
  pluginJobView,
  pluginJobFeedbackCreate,
  pluginJobFeedbacks,
  pluginJobPatch,
  pluginJobSearchResult
} from '@utrad-ical/circus-api-schema';

const feedbackCreated = z.strictObject({
  feedbackId: z.string().describe('ID of the newly registered feedback entry.')
});

export const postPluginJob = defineRoute({
  verb: 'post',
  path: '/plugin-jobs',
  responseStatus: 201,
  description:
    'Queues a CAD job. Requires executePlugin and input series from one accessible domain. Returns 409 (DUPLICATE_JOB) for a duplicate unless force is true, or 422 if the inputs do not match or no runner supports the plug-in.',
  request: pluginJobCreate,
  response: pluginJobCreated
});

export const patchPluginJob = defineRoute({
  verb: 'patch',
  path: '/plugin-jobs/:jobId',
  responseStatus: 204,
  description:
    'Use executePlugin to cancel your own job. Use manageJobs to cancel any job, change the priority of a queued job or invalidate a finished job. Cancellation returns 409 (JOB_ALREADY_STARTED) if stopping the job requires kill: true.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true,
  request: pluginJobPatch
});

export const searchPluginJobs = defineRoute({
  verb: 'get',
  path: '/plugin-jobs',
  query: searchQuery,
  description:
    'Searches jobs visible to the current user. Results omit the CAD output.',
  response: searchResultOf(pluginJobSearchResult)
});

export const searchPluginJobsInMyList = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/list/:myListId',
  query: listSearchQuery,
  description: 'Searches visible jobs in the specified list.',
  response: searchResultOf(pluginJobSearchResult)
});

export const getPluginJob = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId',
  description: 'Returns the job, its execution state, results and feedback.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true,
  response: pluginJobView
});

export const exportPluginJob = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId/export',
  description:
    'Downloads a finished job as job.json with results and feedback, plus selected files under output/. Returns 422 for other job states.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true,
  query: pluginJobExportQuery,
  responseContentTypes: ['application/gzip', 'application/zip']
});

export const getJobLog = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId/log',
  responseContentTypes: ['text/event-stream'],
  description:
    'Streams saved and live log entries as newline-delimited JSON in SSE messages. Resume with the byte offset from Last-Event-ID. Other events are legacy (JSON string), finish (job status) and failure (error message).',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true
});

export const getAttachmentList = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId/attachment',
  description: 'Lists paths relative to the job result directory.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true,
  response: z.array(z.string())
});

export const getAttachment = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId/attachment/:path{.+}',
  responseContentTypes: ['*/*'],
  description:
    'Downloads a result file by relative path. Content-Type depends on the filename and defaults to application/octet-stream.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true
});

export const postConsensualFeedback = defineRoute({
  verb: 'post',
  path: '/plugin-jobs/:jobId/feedback/consensual',
  description:
    'Creates a new consensual feedback entry for the specified plug-in job.',
  requiredPluginPrivilege: 'inputConsensualFeedback',
  requiredSeriesDomainCheck: true,
  request: pluginJobFeedbackCreate,
  response: feedbackCreated
});

export const postPersonalFeedback = defineRoute({
  verb: 'post',
  path: '/plugin-jobs/:jobId/feedback/personal',
  description:
    'Creates a new personal feedback entry for the specified plug-in job.',
  requiredPluginPrivilege: 'inputPersonalFeedback',
  requiredSeriesDomainCheck: true,
  request: pluginJobFeedbackCreate,
  response: feedbackCreated
});

export const getFeedbacks = defineRoute({
  verb: 'get',
  path: '/plugin-jobs/:jobId/feedback',
  description: 'Lists feedback entries for the specified plug-in job.',
  requiredPluginPrivilege: 'readPlugin',
  requiredSeriesDomainCheck: true,
  response: pluginJobFeedbacks
});

export const deleteFeedback = defineRoute({
  verb: 'delete',
  path: '/plugin-jobs/:jobId/feedback/:feedbackId',
  responseStatus: 204,
  description:
    'Deletes one feedback entry or all entries if feedbackId is "all". Delete consensus feedback before deleting individual assessments.',
  requiredPluginPrivilege: 'manageFeedback',
  requiredSeriesDomainCheck: true
});

export default defineRouteGroup({
  name: 'Plugin Jobs',
  description: 'Creates and manages CIRCUS CS plug-in jobs.',
  routes: [
    route(postPluginJob, createPluginJob),
    route(patchPluginJob, handlePatch),
    route(searchPluginJobs, handleSearch),
    route(searchPluginJobsInMyList, handleSearch),
    route(getPluginJob, handleGet),
    route(exportPluginJob, handleExport),
    route(getJobLog, handleLog),
    route(getAttachmentList, handleGetAttachmentList),
    route(getAttachment, handleGetAttachment),
    route(postConsensualFeedback, handlePostFeedback(true)),
    route(postPersonalFeedback, handlePostFeedback(false)),
    route(getFeedbacks, handleGetFeedback),
    route(deleteFeedback, handleDeleteFeedback)
  ]
});
