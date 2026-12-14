import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { requestId } from '@utrad-ical/circus-api-schema/job-runner';
import { httpError } from '../../middleware/errorHandler.ts';
import type { RouteMiddleware } from '../../typings/middlewares.ts';
import type { getJobLog } from './routes.ts';

const missing = (err: unknown) =>
  err instanceof Error && 'code' in err && err.code === 'ENOENT';

// The browser cursor counts bytes in the combined log. Runner sequence
// numbers alone cannot identify entries inserted by the API.
async function* readLog(file: string, offset: number) {
  let rest = '';
  try {
    for await (const chunk of createReadStream(file, {
      start: offset,
      encoding: 'utf8'
    })) {
      const text = rest + chunk;
      const end = text.lastIndexOf('\n') + 1;
      rest = text.slice(end);
      if (end) yield text.slice(0, end);
    }
    // An incomplete line is read again on the next pass.
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

const cursor = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative());

export const handleLog: RouteMiddleware<typeof getJobLog> =
  ({ pluginResultsPath, database }) =>
  async ctx => {
    const { jobId } = ctx.req.param();
    if (!requestId.safeParse(jobId).success) throw httpError(404);
    const start = cursor.safeParse(ctx.req.header('Last-Event-ID') ?? '0');
    if (!start.success) throw httpError(400, 'Invalid log cursor.');
    const dir = path.join(pluginResultsPath, jobId);
    const file = path.join(dir, 'job-log.jsonl');
    ctx.header('X-Accel-Buffering', 'no');
    return streamSSE(ctx, async stream => {
      let offset = start.data;
      let status = ctx.var.job.status;
      let heartbeat = Date.now();
      try {
        await stream.write(': connected\n\n');
        while (!stream.aborted) {
          // Check completion before reading so the final append is included.
          const active = status === 'processing' || status === 'in_queue';
          for await (const lines of readLog(file, offset)) {
            if (stream.aborted) return;
            offset += Buffer.byteLength(lines);
            await stream.writeSSE({
              id: String(offset),
              data: lines.trimEnd()
            });
          }
          if (!active) {
            if (!offset) {
              const legacy = await readFile(
                path.join(dir, 'plugin-log.txt'),
                'utf8'
              ).catch(err => {
                if (!missing(err)) throw err;
              });
              if (legacy)
                await stream.writeSSE({
                  event: 'legacy',
                  data: JSON.stringify(legacy)
                });
            }
            await stream.writeSSE({ event: 'finish', data: status });
            return;
          }
          if (Date.now() - heartbeat >= 15000) {
            await stream.write(': keep-alive\n\n');
            heartbeat = Date.now();
          }
          await stream.sleep(750);
          if (stream.aborted) return;
          const job = await database.db
            .collection('pluginJobs')
            .findOne({ jobId }, { projection: { status: 1 } });
          if (!job) break;
          status = job.status;
        }
      } catch {
        if (!stream.aborted)
          await stream.writeSSE({
            event: 'failure',
            data: 'Could not read the job log.'
          });
      }
    });
  };
