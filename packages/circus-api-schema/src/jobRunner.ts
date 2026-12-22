import { z } from 'zod';
import { plugin } from './plugin.ts';
import { pluginInputs } from './pluginInputs.ts';

// Wire contract between CIRCUS API and the job runner.
export const requestId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const imageId = z.string().regex(/^[a-f0-9]{64}$/);
export const runHeaders = z.object({
  'x-request-id': requestId,
  'x-plugin-id': imageId
});

export const runnerPluginError = z.strictObject({
  image: z.string(),
  pluginId: imageId.optional(),
  code: z.enum([
    'image_not_found',
    'manifest_missing',
    'manifest_invalid',
    'duplicate_image',
    'inspection_failed'
  ]),
  message: z.string()
});
export type RunnerPluginError = z.infer<typeof runnerPluginError>;

export const runnerHealth = z.strictObject({
  id: z.string(),
  version: z.string(),
  status: z.enum(['healthy', 'degraded', 'unhealthy']),
  error: z.string().nullable().default(null),
  pluginErrors: z.array(runnerPluginError).default([]),
  running: z.int().nonnegative()
});

export { pluginInputs } from './pluginInputs.ts';

// Older images can omit type. Preserve extra manifest fields for the API.
export const runnerPlugin = z.strictObject({
  pluginId: imageId,
  manifest: z.looseObject({
    ...plugin
      .omit({ pluginId: true })
      .required({ pluginName: true, version: true }).shape,
    inputs: pluginInputs.optional()
  })
});
export type RunnerPlugin = z.infer<typeof runnerPlugin>;

export const runState = z.enum([
  'running',
  'cancelling',
  'finished',
  'failed',
  'cancelled'
]);
export const runStatus = z.strictObject({
  requestId,
  pluginId: imageId,
  status: runState,
  exitCode: z.int().nullable(),
  message: z.string().nullable(),
  finishedAt: z.iso.datetime().nullable()
});
export type RunStatus = z.infer<typeof runStatus>;

const event = z.strictObject({
  id: z.int().positive(),
  timestamp: z.iso.datetime()
});

// Output is UTF-8 text in chunks, including the original line breaks.
export const runnerEvent = z.discriminatedUnion('type', [
  event.extend({
    type: z.enum(['stdout', 'stderr']),
    message: z.string()
  }),
  event.extend({
    type: z.enum(['finished', 'failed', 'cancelled']),
    exitCode: runStatus.shape.exitCode,
    message: runStatus.shape.message
  })
]);
export type RunnerEvent = z.infer<typeof runnerEvent>;
