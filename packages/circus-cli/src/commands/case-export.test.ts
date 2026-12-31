import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { gzipSync } from 'node:zlib';
import { packTar } from 'modern-tar';
import {
  captureExitCode,
  commandDeps,
  runCommand,
  tempDirectory
} from '../test/command.ts';
import caseExportArgs from './case-export.args.ts';
import caseExport from './case-export.ts';

const setup = async (
  t: TestContext,
  download: (ids: string) => Response | Promise<Response>
) => {
  const outDir = await tempDirectory(t);
  captureExitCode(t);
  const log = t.mock.method(console, 'error', () => {});
  const requests: string[] = [];
  const deps = commandDeps({
    getFetch: () => async resource => {
      if (resource === 'progress') throw new Error('Progress unavailable');
      const url = new URL(resource, 'https://example.test/');
      assert.equal(url.pathname, '/cases/export-mhd');
      const ids = url.searchParams.get('caseIds');
      assert.ok(ids);
      requests.push(ids);
      return download(ids);
    }
  });
  const run = (...args: string[]) =>
    runCommand(
      'case',
      caseExportArgs,
      caseExport,
      ['-o', outDir, ...args],
      deps
    );
  return { outDir, log, requests, run };
};

const archive = async (id: string, name = 'vol00.raw') =>
  new Response(
    gzipSync(
      await packTar([
        { header: { name: id + '/data.json', size: 2 }, body: '{}' },
        { header: { name: id + '/' + name, size: 1 }, body: id }
      ])
    )
  );

async function* interruptedDownload() {
  yield new TextEncoder().encode('partial response');
  throw new Error('Connection lost');
}

test('skips a failed case and continues with one case per request', async t => {
  const { outDir, log, requests, run } = await setup(t, ids => {
    if (ids === 'B') throw new Error('Case is unavailable');
    return archive(ids);
  });

  await run('--skip-on-error', 'A', 'B', 'C');

  assert.deepEqual(requests, ['A', 'B', 'C']);
  assert.deepEqual((await fs.readdir(outDir)).sort(), ['A', 'C']);
  assert.equal(await fs.readFile(join(outDir, 'A', 'vol00.raw'), 'utf8'), 'A');
  assert.equal(await fs.readFile(join(outDir, 'C', 'vol00.raw'), 'utf8'), 'C');
  assert.equal(
    log.mock.calls.find(c =>
      String(c.arguments[0]).startsWith('Failed to export case')
    )?.arguments[0],
    'Failed to export case B: Case is unavailable'
  );
  assert.equal(
    log.mock.calls.at(-1)?.arguments[0],
    'Exported 2 case(s), 1 failed.'
  );
  assert.equal(process.exitCode, 1);
});

test('continues after cleaning up an interrupted download', async t => {
  const { outDir, log, requests, run } = await setup(t, ids =>
    ids === 'A'
      ? new Response(ReadableStream.from(interruptedDownload()))
      : new Response(ids)
  );
  await run('--skip-on-error', '--zip', 'A', 'B');

  assert.deepEqual(requests, ['A', 'B']);
  assert.deepEqual(await fs.readdir(outDir), ['B.zip']);
  assert.equal(await fs.readFile(join(outDir, 'B.zip'), 'utf8'), 'B');
  assert.equal(
    log.mock.calls.find(c =>
      String(c.arguments[0]).startsWith('Failed to export case')
    )?.arguments[0],
    'Failed to export case A: Connection lost'
  );
  assert.equal(process.exitCode, 1);
});

test('reads IDs from files and stops at the first failed case by default', async t => {
  const { outDir, requests, run } = await setup(t, ids =>
    ids === 'C'
      ? new Response(ReadableStream.from(interruptedDownload()))
      : new Response(ids)
  );
  const list = join(outDir, 'cases.txt');
  const more = join(outDir, 'more.txt');
  await fs.writeFile(list, 'A\nB\n');
  await fs.writeFile(more, 'B\nC\nD\nE\n');

  await assert.rejects(
    run('--tgz', '--ids-from', list, more),
    /Connection lost/
  );

  assert.deepEqual(requests, ['A', 'B', 'C']);
  assert.deepEqual((await fs.readdir(outDir)).sort(), [
    'A.tar.gz',
    'B.tar.gz',
    'cases.txt',
    'more.txt'
  ]);
});

test('rejects input files without case IDs before creating the output directory', async t => {
  const dir = await tempDirectory(t);
  const list = join(dir, 'cases.txt');
  const outDir = join(dir, 'output');
  await fs.writeFile(list, '\n  # No case IDs\n\n');

  await assert.rejects(
    runCommand(
      'case',
      caseExportArgs,
      caseExport,
      ['-f', list, '--outdir', outDir],
      commandDeps()
    ),
    /No case IDs found in the input files/
  );
  assert.deepEqual(await fs.readdir(dir), ['cases.txt']);
});

test('rejects an existing case directory before downloading', async t => {
  const { outDir, requests, run } = await setup(t, archive);
  await fs.mkdir(join(outDir, 'A'));
  await assert.rejects(run('A'), /Output already exists/);
  assert.deepEqual(requests, []);
  assert.deepEqual(await fs.readdir(join(outDir, 'A')), []);
});

test('does not overwrite an archive created during the download', async t => {
  const { outDir, run } = await setup(t, async id => {
    await fs.writeFile(join(outDir, 'A.tar.gz'), 'existing archive');
    return new Response(id);
  });

  await assert.rejects(run('--tgz', 'A'), /Output already exists/);
  assert.deepEqual(await fs.readdir(outDir), ['A.tar.gz']);
  assert.equal(
    await fs.readFile(join(outDir, 'A.tar.gz'), 'utf8'),
    'existing archive'
  );
});

test('rejects unsafe entries and removes the partial export', async t => {
  const { outDir, run } = await setup(t, id => archive(id, '../escape'));
  await assert.rejects(run('A'), /Invalid export name/);
  assert.deepEqual(await fs.readdir(outDir), []);
});

test('warns about a cleanup failure and continues exporting', async t => {
  const { outDir, log, requests, run } = await setup(
    t,
    ids => new Response(ids)
  );
  const warnings = t.mock.method(console, 'warn', () => {});
  const remove = fs.rm;
  let remainingDirectory: string | undefined;
  t.mock.method(fs, 'rm', async (...args: Parameters<typeof fs.rm>) => {
    const [target] = args;
    if (
      typeof target === 'string' &&
      target.startsWith(join(outDir, '.export-')) &&
      !remainingDirectory
    ) {
      remainingDirectory = target;
      throw new Error('Resource busy');
    }
    await remove(...args);
  });

  await run('--skip-on-error', '--tgz', 'A', 'B');

  assert.deepEqual(requests, ['A', 'B']);
  assert.ok(remainingDirectory);
  assert.equal(
    warnings.mock.calls[0].arguments[0],
    `Warning: could not remove temporary directory ${remainingDirectory}: Resource busy`
  );
  assert.equal(await fs.readFile(join(outDir, 'A.tar.gz'), 'utf8'), 'A');
  assert.equal(await fs.readFile(join(outDir, 'B.tar.gz'), 'utf8'), 'B');
  assert.equal(
    log.mock.calls.at(-1)?.arguments[0],
    'Exported 2 case(s), 0 failed.'
  );
  assert.equal(process.exitCode, undefined);
});
