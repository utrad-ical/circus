import path from 'node:path';
import { z } from 'zod';

export const runnerToken = z.string().regex(/^[A-Za-z0-9._~+/-]+=*$/);

const absolutePath = z
  .string()
  .refine(p => path.isAbsolute(p), 'Expected an absolute path');
const gpu = z.union([
  z.int().nonnegative(),
  z.string().regex(/^GPU-[a-fA-F0-9-]+$/)
]);

const pluginConfig = z.strictObject({
  image: z.string().trim().min(1),
  // Seconds. Zero disables the execution timeout.
  timeout: z.int().min(0).max(2147483).default(3000),
  gpus: z.union([z.literal('all'), z.array(gpu).min(1)]).optional()
});

export const runnerConfig = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  workDir: absolutePath.default('/var/circus/runner'),
  // Host path of the same directory, for Docker-outside-of-Docker.
  hostWorkDir: absolutePath.optional(),
  retentionSeconds: z.int().positive().default(3600),
  // Optional local safety limit. Scheduling belongs to CIRCUS API.
  maxConcurrency: z.int().positive().optional(),
  plugins: z.array(pluginConfig)
});
export type RunnerConfig = z.infer<typeof runnerConfig>;
export type PluginConfig = z.infer<typeof pluginConfig>;
