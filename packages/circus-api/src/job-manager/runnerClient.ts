import { z } from 'zod';
import {
  runnerEvent,
  runnerHealth,
  runnerPlugin,
  runStatus,
  type RunnerEvent
} from '@utrad-ical/circus-api-schema/job-runner';
import type { Connection } from '@utrad-ical/circus-api-schema/job-manager';
import pkg from '../../package.json' with { type: 'json' };

export class Unavailable extends Error {}
export class JobError extends Error {}

const tar = 'application/x-tar';

async function* readEvents(source: ReadableStream<Uint8Array>) {
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const bytes of source) {
    const chunk = decoder.decode(bytes, { stream: true });
    buffer += chunk;
    let end: number;
    while ((end = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const lines = buffer.slice(0, end).split(/\r?\n/);
      buffer = buffer.slice(end).replace(/^\r?\n\r?\n/, '');
      const data = lines
        .filter(l => l.startsWith('data:'))
        .map(l => l.slice(5))
        .join('\n');
      if (!data) {
        yield null; // heartbeat
        continue;
      }
      const event = runnerEvent.parse(JSON.parse(data));
      const field = (name: string) =>
        lines
          .find(l => l.startsWith(name + ':'))
          ?.slice(name.length + 1)
          .trim();
      if (field('id') !== String(event.id) || field('event') !== event.type)
        throw new JobError('Inconsistent runner event');
      yield event;
    }
  }
  throw new Unavailable('Log stream disconnected');
}

export const createRunnerClient = (config: Connection) => {
  const { id, endpoint, token, maxConcurrency } = config;
  const base = endpoint.replace(/\/+$/, '');
  const request = async <T>(
    path: string,
    signal: AbortSignal,
    consume: (res: Response, body: ReadableStream<Uint8Array>) => Promise<T>,
    options: {
      method?: string;
      headers?: Record<string, string>;
      input?: ReadableStream<Uint8Array>;
      onUpload?: () => Promise<void>;
    } = {}
  ) => {
    // Limit inactivity, not total execution or transfer time.
    const controller = new AbortController();
    const combined = AbortSignal.any([signal, controller.signal]);
    let readingInput = false;
    const timeout = setTimeout(() => {
      if (!readingInput) controller.abort();
    }, 30000);
    const progress = () =>
      new TransformStream<Uint8Array, Uint8Array>({
        transform(bytes, out) {
          timeout.refresh();
          out.enqueue(bytes);
        }
      });
    // Only source read errors mean input generation failed. A broken
    // connection can also cancel the request body after the runner accepted it.
    const reader = options.input?.getReader();
    let sourceFailed = false;
    const upload =
      reader &&
      new ReadableStream<Uint8Array>(
        {
          async pull(out) {
            // Reading the next DICOM series can take longer than the network
            // timeout. Refresh also restarts a timer that fired during the read.
            readingInput = true;
            try {
              const { value, done } = await reader.read().catch(error => {
                sourceFailed = true;
                throw error;
              });
              if (done) return out.close();
              if (value.length) await options.onUpload?.();
              out.enqueue(value);
            } finally {
              readingInput = false;
              if (!combined.aborted) timeout.refresh();
            }
          },
          cancel: reason => reader.cancel(reason)
        },
        { highWaterMark: 0 }
      );
    try {
      const init = {
        method: options.method,
        redirect: 'error' as const,
        signal: combined,
        headers: { ...options.headers, Authorization: 'Bearer ' + token },
        duplex: 'half' as const,
        body: upload
      };
      const res = await fetch(base + path, init).catch(() => {
        throw new Unavailable('No response from runner');
      });
      const healthReport = path === '/health' && res.status === 503;
      if (
        (res.status >= 500 && !healthReport) ||
        res.status === 401 ||
        res.status === 403
      ) {
        await res.body?.cancel();
        throw new Unavailable(
          res.status === 401 || res.status === 403
            ? 'Runner authentication failed'
            : 'Runner unavailable (HTTP ' + res.status + ')'
        );
      }
      const body =
        res.body?.pipeThrough(progress(), { signal: combined }) ??
        new Response('').body!;
      return await consume(res, body);
    } catch (error) {
      signal.throwIfAborted();
      if (sourceFailed) throw new JobError('Could not generate CAD input');
      if (controller.signal.aborted || error instanceof TypeError)
        throw new Unavailable('Interrupted runner transfer');
      throw error;
    } finally {
      clearTimeout(timeout);
      controller.abort();
      await reader?.cancel().catch(() => {});
    }
  };

  return {
    id,
    maxConcurrency,
    async probe(signal: AbortSignal) {
      const health = await request('/health', signal, async (res, body) => {
        if (res.status !== 200 && res.status !== 503)
          throw new Unavailable('Could not query runner');
        const report = runnerHealth.safeParse(
          await new Response(body).json().catch(() => null)
        );
        if (
          !report.success ||
          (res.status === 503 && report.data.status !== 'unhealthy')
        )
          throw new Unavailable(`Invalid health response (HTTP ${res.status})`);
        return report.data;
      });
      if (health.id !== id || health.version !== pkg.version)
        return {
          status: 'incompatible' as const,
          version: health.version,
          error:
            health.id !== id
              ? 'Runner ID mismatch'
              : 'Expected version ' + pkg.version,
          plugins: [],
          pluginErrors: [],
          running: null
        };
      const plugins =
        health.status === 'unhealthy'
          ? null
          : await request('/plugins', signal, async (res, body) => {
              if (!res.ok) throw new Unavailable('Could not query runner');
              return z
                .array(runnerPlugin)
                .parse(await new Response(body).json());
            });
      return {
        status: health.status,
        version: health.version,
        error: health.error,
        pluginErrors: health.pluginErrors,
        plugins,
        running: health.running
      };
    },
    displays(
      pluginId: string,
      signal: AbortSignal,
      extract: (body: ReadableStream<Uint8Array>) => Promise<void>
    ) {
      return request(
        '/plugins/' + pluginId + '/displays',
        signal,
        async (res, body) => {
          if (res.status === 404) return;
          if (!res.ok || res.headers.get('Content-Type')?.split(';')[0] !== tar)
            throw new Unavailable();
          await extract(body);
        }
      );
    },
    submit(
      requestId: string,
      pluginId: string,
      input: ReadableStream<Uint8Array>,
      signal: AbortSignal,
      onUpload: () => Promise<void>
    ) {
      return request(
        '/run',
        signal,
        async (res, body) => {
          if (res.status === 429) {
            const seconds = Number(res.headers.get('Retry-After'));
            return {
              retryAfter:
                Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 5
            };
          }
          if (res.status === 409)
            throw new Unavailable('Upload still in progress');
          if (res.status !== 202)
            throw new JobError(
              'Runner rejected input (HTTP ' + res.status + ')'
            );
          const reply = await new Response(body).json().catch(() => null);
          if (reply?.requestId !== requestId)
            throw new Unavailable('Unknown submission status');
          return null;
        },
        {
          method: 'POST',
          input,
          onUpload,
          headers: {
            'X-Request-ID': requestId,
            'X-Plugin-ID': pluginId,
            'Content-Type': tar
          }
        }
      );
    },
    status(requestId: string, pluginId: string, signal: AbortSignal) {
      return request('/status/' + requestId, signal, async (res, body) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Unavailable();
        const state = runStatus.parse(await new Response(body).json());
        if (state.requestId !== requestId || state.pluginId !== pluginId)
          throw new JobError('Runner returned an unexpected execution');
        return state;
      });
    },
    logs(
      requestId: string,
      after: number,
      signal: AbortSignal,
      onEvent: (e: RunnerEvent | null) => Promise<void>
    ) {
      return request(
        '/logs/' + requestId,
        signal,
        async (res, body) => {
          if (res.status === 404)
            throw new JobError('Runner lost execution logs');
          if (!res.ok) throw new Unavailable();
          for await (const event of readEvents(body)) {
            if (event && event.id <= after) continue;
            await onEvent(event);
            if (event) {
              after = event.id;
              if ('exitCode' in event) return event;
            }
          }
          throw new Unavailable();
        },
        { headers: { 'Last-Event-ID': String(after) } }
      );
    },
    cancel(requestId: string, signal: AbortSignal) {
      return request(
        '/cancel/' + requestId,
        signal,
        async res => {
          if (!res.ok && res.status !== 409) throw new Unavailable();
        },
        { method: 'POST' }
      );
    },
    result(
      requestId: string,
      signal: AbortSignal,
      extract: (body: ReadableStream<Uint8Array>) => Promise<void>
    ) {
      return request('/result/' + requestId, signal, async (res, body) => {
        if (res.status === 404) throw new JobError('Runner result has expired');
        if (!res.ok) throw new Unavailable();
        if (res.headers.get('Content-Type')?.split(';')[0] !== tar)
          throw new JobError('Expected a tar archive');
        await extract(body);
      });
    },
    acknowledge(requestId: string, signal: AbortSignal) {
      return request(
        '/result/' + requestId,
        signal,
        async res => {
          if (!res.ok && res.status !== 404) throw new Unavailable();
        },
        { method: 'DELETE' }
      );
    }
  };
};
