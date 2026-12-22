import { z } from 'zod';
import { pluginJobDoc } from './pluginJob.ts';
import { dateField } from './formats.ts';
import {
  imageId,
  runnerEvent,
  runnerHealth,
  runnerPluginError
} from './jobRunner.ts';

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

export type { Execution } from './pluginJob.ts';
export const managedJobDoc = pluginJobDoc.required({ priority: true });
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

export const jobRunners = z.array(
  z.strictObject({
    id: z.string(),
    endpoint: z.string(),
    maxConcurrency: z.int(),
    running: z.int().nullable(),
    slotJobIds: z.array(z.string()),
    version: z.string().nullable(),
    checkedAt: dateField().nullable(),
    error: z.string().nullable(),
    status: runnerHealth.shape.status.or(
      z.enum(['incompatible', 'unavailable'])
    ),
    pluginErrors: z.array(runnerPluginError),
    retryAt: dateField().nullable(),
    plugins: z.array(
      z.strictObject({
        pluginId: imageId,
        enabled: z.boolean(),
        pluginName: z.string(),
        version: z.string()
      })
    )
  })
);
export type JobRunners = z.input<typeof jobRunners>;
export const isRunnerReady = (status: JobRunners[number]['status']) =>
  status === 'healthy' || status === 'degraded';
export const runnerPluginPatch = z.strictObject({
  enabled: z.boolean(),
  confirmDisableLast: z.literal(true).optional()
});
export const registerPlugin = z.strictObject({ pluginId: imageId });
