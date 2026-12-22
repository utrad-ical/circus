import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { HTTPException } from 'hono/http-exception';
import { matchedRoutes } from 'hono/route';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import {
  imageId,
  requestId,
  runHeaders,
  runnerHealth
} from '@utrad-ical/circus-api-schema/job-runner';
import pkg from '../package.json' with { type: 'json' };
import { runnerToken } from './config.ts';
import type { Runner } from './runner.ts';

const archiveType = 'application/x-tar';
const archive = (stream: ReadableStream<Uint8Array>) =>
  new Response(stream, {
    headers: { 'Content-Type': archiveType, 'Cache-Control': 'no-store' }
  });

export const createApp = (runner: Runner, token: string) => {
  const app = new Hono();
  const { logger } = runner;
  app.onError((err, c) =>
    err instanceof HTTPException
      ? err.getResponse()
      : c.text('Internal Server Error', 500)
  );
  app.use('*', async (c, next) => {
    const startedAt = performance.now();
    c.header('Cache-Control', 'no-store');
    await next();
    // Authentication can reject the request before the route handler runs.
    const route = matchedRoutes(c).find(r => r.method !== 'ALL');
    const status = c.res.status;
    const fields = {
      method: c.req.method,
      route: route?.path ?? null,
      status,
      durationMs: performance.now() - startedAt
    };
    if (status >= 500)
      logger.error({ ...fields, err: c.error }, 'HTTP request failed');
    else if (status >= 400) logger.warn(fields, 'HTTP request rejected');
    else logger.debug(fields, 'HTTP request completed');
  });
  app.use(
    '*',
    bearerAuth({
      token: runnerToken.parse(token),
      invalidAuthenticationHeader: {
        message: () => new Response('Unauthorized', { status: 401 })
      }
    })
  );

  app.get('/health', async c => {
    const health = await runner.health();
    return c.json(
      runnerHealth.parse({
        id: runner.config.id,
        version: pkg.version,
        ...health,
        running: runner.running()
      }),
      health.status === 'unhealthy' ? 503 : 200
    );
  });
  if (runner.startupError)
    app.use('*', async c => c.text('Runner initialization failed', 503));
  app.get('/plugins', c =>
    c.json([...runner.plugins.values()].map(v => v.plugin))
  );
  app.get('/plugins/:pluginId/displays', async c => {
    const id = c.req.param('pluginId');
    if (!imageId.safeParse(id).success || !runner.plugins.has(id))
      return c.notFound();
    const stream = await runner.engine.displays(id);
    return stream ? archive(stream) : c.notFound();
  });

  app.post('/run', async c => {
    const headers = runHeaders.safeParse(c.req.header());
    if (!headers.success)
      return c.text('Expected X-Request-ID and X-Plugin-ID', 400);
    if (c.req.header('content-type')?.split(';')[0] !== archiveType)
      return c.text('Expected application/x-tar', 415);
    if (!c.req.raw.body) return c.text('Missing input archive', 400);
    const { 'x-request-id': id, 'x-plugin-id': pluginId } = headers.data;
    const outcome = await runner.submit(id, pluginId, c.req.raw.body);
    switch (outcome) {
      case 'unavailable':
        return c.text('Docker unavailable', 503);
      case 'unknown':
        return c.notFound();
      case 'retired':
        return c.text('Execution data expired', 410);
      case 'conflict':
        return c.text('Request ID already in use', 409);
      case 'busy':
        c.header('Retry-After', '5');
        return c.text('No available slots', 429);
      case 'invalid':
        return c.text('Invalid input archive', 400);
      case 'accepted':
        return c.json({ requestId: id }, 202);
    }
  });

  const lookup = (id: string) =>
    requestId.safeParse(id).success ? runner.status(id) : undefined;
  app.get('/status/:id', c => {
    const job = lookup(c.req.param('id'));
    return job ? c.json(job) : c.notFound();
  });
  app.post('/cancel/:id', c => {
    const job = lookup(c.req.param('id'));
    if (!job) return c.notFound();
    if (job.status === 'cancelled') return c.body(null, 204);
    if (job.finishedAt) return c.text('Already finished', 409);
    runner.cancel(job.requestId);
    return c.body(null, 202);
  });
  app.get('/result/:id', c => {
    const job = lookup(c.req.param('id'));
    if (!job) return c.notFound();
    if (job.status !== 'finished') return c.text('Result unavailable', 409);
    return archive(runner.result(job.requestId));
  });
  app.delete('/result/:id', async c => {
    const job = lookup(c.req.param('id'));
    if (!job) return c.notFound();
    if (!job.finishedAt) return c.text('Still running', 409);
    await runner.discard(job.requestId);
    return c.body(null, 204);
  });
  app.get('/logs/:id', c => {
    const job = lookup(c.req.param('id'));
    if (!job) return c.notFound();
    const cursor = z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.int().nonnegative())
      .safeParse(c.req.header('Last-Event-ID') ?? '0');
    if (!cursor.success) return c.text('Invalid Last-Event-ID', 400);
    const id = job.requestId;
    c.header('X-Accel-Buffering', 'no');
    return streamSSE(c, async stream => {
      try {
        let after = cursor.data;
        let lastSent = Date.now();
        while (!stream.aborted) {
          const events = runner.events(id, after);
          if (events.length) {
            for (const event of events) {
              if (stream.aborted) return;
              await stream.writeSSE({
                id: String(event.id),
                event: event.type,
                data: JSON.stringify(event)
              });
              after = event.id;
            }
            lastSent = Date.now();
            continue;
          }
          const current = runner.status(id);
          if (!current || current.finishedAt) return;
          if (Date.now() - lastSent >= 10000) {
            await stream.write(': heartbeat\n\n');
            lastSent = Date.now();
          }
          await stream.sleep(200);
        }
      } catch (err) {
        logger.error({ err, requestId: id }, 'Failed to stream execution logs');
      }
    });
  });
  return app;
};
