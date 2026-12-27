import { progressCreated } from '@utrad-ical/circus-api-schema';
import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { handleGet, handlePost } from './index.ts';

export const postProgress = defineRoute({
  verb: 'post',
  path: '/progress',
  responseStatus: 201,
  description:
    'Issues a progress ID for an import or export. Send an empty JSON object.',
  response: progressCreated
});

export const getProgress = defineRoute({
  verb: 'get',
  path: '/progress/:progressId',
  responseContentTypes: ['text/event-stream'],
  description:
    'Streams progress, log, finish and error events with JSON data for this progress ID.'
});

export default defineRouteGroup({
  name: 'Progress',
  description:
    'Reports the progress of long-running requests such as downloads. Issue a progress ID first, pass it to the request, and subscribe to its server-sent events.',
  routes: [route(postProgress, handlePost), route(getProgress, handleGet)]
});
