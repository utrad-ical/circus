import { z } from 'zod';
import { pluginJobDoc } from './pluginJob.ts';
import { requestId, runnerEvent } from './jobRunner.ts';

export { resultsSchema } from './pluginResults.ts';

const connection = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  endpoint: z.url({ protocol: /^https?$/ }).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash;
  }),
  token: z.string().regex(/^[A-Za-z0-9._~+/-]+=*$/),
  maxConcurrency: z.int().positive().default(1)
});
export type Connection = z.infer<typeof connection>;

const seconds = z.int().positive().max(2147483);
export const jobManagerConfig = z.strictObject({
  runners: z
    .array(connection)
    .refine(
      list => new Set(list.map(c => c.id)).size === list.length,
      'Runner IDs must be unique'
    ),
  maxConcurrentUploads: z.int().positive().default(4),
  healthIntervalSeconds: seconds.default(15),
  unreachableTimeoutSeconds: seconds.default(600)
});

export const execution = z.strictObject({
  runnerId: connection.shape.id,
  requestId,
  phase: z.enum([
    'preparing',
    'submitting',
    'running',
    'cancelling',
    'collectingLogs',
    'retrieving',
    'validating'
  ]),
  lastContactAt: z.date(),
  unreachableSince: z.date().optional(),
  cancelRequested: z.boolean().optional()
});
export type Execution = z.infer<typeof execution>;

// Separate until the queue migration switches the API over to these documents.
export const managedJobDoc = pluginJobDoc.extend({
  priority: z.int(),
  execution: execution.optional()
});
export type ManagedJob = z.infer<typeof managedJobDoc>;

export const jobLogEntry = z.union([
  runnerEvent,
  z.strictObject({
    type: z.literal('manager'),
    timestamp: z.iso.datetime(),
    message: z.string()
  })
]);
export type JobLogEntry = z.infer<typeof jobLogEntry>;
