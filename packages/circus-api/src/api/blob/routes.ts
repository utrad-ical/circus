import { defineRoute, defineRouteGroup, route } from '../../defineRoute.ts';
import { handleGet, handlePut } from './index.ts';

export const getBlobHash = defineRoute({
  verb: 'get',
  path: '/blob/:hash',
  responseContentTypes: ['application/octet-stream'],
  description: 'Downloads the binary object with the specified SHA-1 hash.'
});

export const putBlobHash = defineRoute({
  verb: 'put',
  path: '/blob/:hash',
  responseStatus: 201,
  description:
    'Stores a nonempty binary object of up to 20 MiB. Use the lowercase SHA-1 hash of the uncompressed bytes as the path parameter. The body may be gzip-compressed with Content-Encoding: gzip.',
  expectedContentType: 'application/octet-stream'
});

export default defineRouteGroup({
  name: 'BLOBs',
  description: 'Manages BLOB objects with a hash.',
  routes: [route(getBlobHash, handleGet), route(putBlobHash, handlePut)]
});
