import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { packTar } from 'modern-tar';
import { commandDeps, runCommand, tempDirectory } from '../test/command.ts';
import attachmentsArgs from './job-attachments.args.ts';
import attachments from './job-attachments.ts';
import exportArgs from './job-export.args.ts';
import exportJobs from './job-export.ts';
import results from './job-results.ts';
import show from './job-show.ts';

test('piped show includes feedback, while results prints only the CAD data', async t => {
  const job = {
    jobId: 'abc',
    results: { score: 0.31 },
    feedbacks: [{ data: true }]
  };
  const deps = commandDeps({
    getFetch: () => async path => {
      assert.equal(path, 'plugin-jobs/abc');
      return Response.json(job);
    }
  });
  const log = t.mock.method(console, 'log', () => {});
  await show(deps)('abc', {});
  await results(deps)('abc');
  assert.deepEqual(
    log.mock.calls.map(c => JSON.parse(c.arguments[0])),
    [job, job.results]
  );
});

test('downloads a nested attachment with URL-sensitive characters and protects existing files', async t => {
  const dest = join(await tempDirectory(t), 'file.raw');
  const deps = commandDeps({
    getFetch: () => async path => {
      assert.equal(path, 'plugin-jobs/abc/attachment/data/file%20%231.raw');
      return new Response(new Uint8Array([0, 255]));
    }
  });
  const save = () =>
    runCommand(
      'job',
      attachmentsArgs,
      attachments,
      ['abc', 'data/file #1.raw', '-o', dest],
      deps
    );
  await save();
  await assert.rejects(save(), { code: 'EEXIST' });
  assert.deepEqual([...(await readFile(dest))], [0, 255]);
});

test('job export streams nested output, filters on the server and rejects traversal', async t => {
  t.mock.method(console, 'error', () => {});
  const dir = await tempDirectory(t);
  const deps = commandDeps({
    getFetch: () => async path => {
      const url = new URL(path, 'https://example.test/');
      assert.equal(url.pathname, '/plugin-jobs/abc/export');
      assert.deepEqual(url.searchParams.getAll('include'), [
        '**/*.raw',
        '*.json'
      ]);
      assert.equal(url.searchParams.has('noAttachments'), false);
      const tar = await packTar([
        { header: { name: 'abc/job.json', size: 2 }, body: '{}' },
        { header: { name: 'abc/output/mask/0.raw', size: 2 }, body: 'ok' }
      ]);
      return new Response(gzipSync(tar));
    }
  });
  await runCommand(
    'job',
    exportArgs,
    exportJobs,
    ['-o', dir, '--include', '**/*.raw', '--include', '*.json', 'abc'],
    deps
  );
  assert.equal(
    await readFile(join(dir, 'abc/output/mask/0.raw'), 'utf8'),
    'ok'
  );
  const unsafe = commandDeps({
    getFetch: () => async path => {
      assert.match(path, /noAttachments=1/);
      return new Response(
        gzipSync(
          await packTar([
            {
              header: { name: 'bad/output/../../../escape', size: 1 },
              body: 'x'
            }
          ])
        )
      );
    }
  });
  await assert.rejects(
    runCommand('job', exportArgs, exportJobs, ['bad', '-n', '-o', dir], unsafe),
    /Invalid export name/
  );
  assert.deepEqual(await readdir(dir), ['abc']);
});
