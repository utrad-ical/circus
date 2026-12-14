import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRunnerClient } from './runnerClient.ts';

test('time spent generating input is excluded from the network idle timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const client = createRunnerClient({
    id: 'test',
    endpoint: 'http://localhost',
    token: 'test',
    maxConcurrency: 1
  });
  let aborted = false;
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: string, init: RequestInit) => {
      await new Response(init.body).arrayBuffer();
      aborted = init.signal!.aborted;
      return Response.json({ requestId: 'one' }, { status: 202 });
    }
  );
  const input = new ReadableStream<Uint8Array>(
    {
      pull(out) {
        t.mock.timers.tick(31000);
        out.enqueue(new Uint8Array([1]));
        out.close();
      }
    },
    { highWaterMark: 0 }
  );
  await client.submit(
    'one',
    'a'.repeat(64),
    input,
    new AbortController().signal,
    async () => {}
  );
  assert.equal(aborted, false);
});
