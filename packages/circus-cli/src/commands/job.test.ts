import { ApiError } from '../utils/createAuthorizedFetch.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureExitCode, commandDeps, runCommand } from '../test/command.ts';
import cancelArgs from './job-cancel.args.ts';
import cancel from './job-cancel.ts';
import watchArgs from './job-watch.args.ts';
import watch from './job-watch.ts';

test('cancel never escalates to kill and continues with the other jobs', async t => {
  captureExitCode(t);
  const errors = t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'log', () => {});
  const requests: unknown[] = [];
  const deps = commandDeps({
    getFetch: () => async (url, init) => {
      requests.push([url, JSON.parse(String(init?.body))]);
      if (url.endsWith('/queued')) return new Response(null, { status: 204 });
      if (url.endsWith('/running'))
        throw new ApiError(
          409,
          { error: 'Already running.', code: 'JOB_ALREADY_STARTED' },
          url
        );
      throw new ApiError(422, {}, url);
    }
  });
  const ids = ['running', 'finished', 'queued'];
  await runCommand('job', cancelArgs, cancel, ids, deps);
  assert.deepEqual(
    requests,
    ids.map(id => ['plugin-jobs/' + id, { status: 'cancelled', kill: false }])
  );
  assert.match(errors.mock.calls[0].arguments[0], /running.*--kill/);
  assert.doesNotMatch(errors.mock.calls[1].arguments[0], /--kill/);
  assert.equal(process.exitCode, 1);
});

test('quiet watch waits for the final job status even after CAD exits successfully', async t => {
  captureExitCode(t);
  const deps = commandDeps({
    getFetch: () => async () =>
      new Response(
        'data: {"type":"finished","exitCode":0}\n\nevent: finish\ndata: failed\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } }
      )
  });
  await runCommand('job', watchArgs, watch, ['test', '--quiet'], deps);
  assert.equal(process.exitCode, 1);
});
