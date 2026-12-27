// Writes the routes of the API and their schemas to `api-reference.json`,
// which circus-docs reads to build the API reference.
//
//   pnpm -F @utrad-ical/circus-api run api-reference

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { myListResourceType } from '@utrad-ical/circus-api-schema';
import { z } from 'zod';
import type { BoundRoute, RouteGroup } from '../src/defineRoute.ts';
import glob from '../src/utils/glob.ts';

const root = path.join(import.meta.dirname, '..');
const apiDir = path.join(root, 'src/api');
const outFile = path.join(root, 'api-reference.json');

// The JSON format (dates are strings); types that JSON Schema cannot
// express (such as custom checks) become `{}`
const toJsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });

// Path parameters with the same name have the same meaning across routes.
const pathFields: Record<string, z.ZodType> = {
  caseId: z.string().describe('ID of the case.'),
  domain: z.string().describe('Destination domain for the upload.'),
  feedbackId: z
    .string()
    .describe('Feedback ID or "all" to delete every entry.'),
  hash: z.string().describe('Lowercase SHA-1 hash of the binary data.'),
  jobId: z.string().describe('ID of the CAD job.'),
  myListId: z.string().describe('ID of the list.'),
  path: z
    .string()
    .describe(
      'Relative file path from the attachment list, including any subdirectories.'
    ),
  pluginId: z.string().describe('ID of the plug-in version.'),
  progressId: z.string().describe('ID returned by POST /progress.'),
  projectId: z.string().describe('ID of the project.'),
  resourceId: z.string().describe('Series UID, case ID or job ID.'),
  resourceType: myListResourceType,
  seriesUid: z.string().describe('DICOM Series Instance UID.'),
  userEmail: z.string().describe('Email address of the user.')
};

const pathParameters = (pattern: string) => {
  const fields = Array.from(pattern.matchAll(/:(\w+)/g), ([, name]) => [
    name,
    pathFields[name] ?? z.string()
  ]);
  return fields.length
    ? toJsonSchema(z.strictObject(Object.fromEntries(fields)))
    : undefined;
};

const toEntry = (route: BoundRoute) => {
  const {
    handler,
    internal,
    forDebug,
    query,
    request,
    response,
    expectedContentType,
    responseStatus = 200,
    responseContentTypes,
    ...rest
  } = route;
  const contentType =
    expectedContentType ??
    (['post', 'put', 'patch'].includes(route.verb)
      ? 'application/json'
      : undefined);
  return {
    ...rest,
    pathParams: pathParameters(route.path),
    query: query && toJsonSchema(query),
    expectedContentType: contentType,
    request: request && toJsonSchema(request),
    responseStatus,
    responseContentTypes:
      responseContentTypes ?? (response ? ['application/json'] : []),
    response: response && toJsonSchema(response)
  };
};

const files = (await glob(path.join(apiDir, '**/routes.ts'))).sort();
const categories = [];
for (const file of files) {
  const group = ((await import(file)) as { default: RouteGroup }).default;
  if (group.internal) continue;
  const routes = group.routes.filter(r => !r.internal && !r.forDebug);
  if (!routes.length) continue;
  categories.push({
    category: path
      .relative(apiDir, path.dirname(file))
      .split(path.sep)
      .join('/'),
    name: group.name,
    description: group.description,
    routes: routes.map(toEntry)
  });
}

await fs.writeFile(outFile, JSON.stringify(categories, null, 2) + '\n');
console.log(`Wrote ${path.relative(process.cwd(), outFile)}`);
