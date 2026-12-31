import { ApiError } from '../utils/createAuthorizedFetch.ts';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { packTar, unpackTar } from 'modern-tar';
import {
  captureExitCode,
  commandDeps,
  runCommand,
  tempDirectory
} from '../test/command.ts';
import seriesExportArgs from './series-export.args.ts';
import seriesExport from './series-export.ts';
import seriesPackForJobArgs from './series-pack-for-job.args.ts';
import seriesPackForJob from './series-pack-for-job.ts';
import seriesImportArgs from './series-import.args.ts';
import seriesImport from './series-import.ts';

test('uploads loose files and archives in batches and reports partial failure', async t => {
  const log = t.mock.method(console, 'log', () => {});
  captureExitCode(t);
  const directory = await tempDirectory(t);
  const loose = join(directory, 'sample.dcm');
  const archive = join(directory, 'archive.zip');
  const extra = join(directory, 'extra.dcm');
  const archiveBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 5, 6]);
  await writeFile(loose, 'DICOM fixture');
  await writeFile(archive, archiveBytes);
  await writeFile(extra, 'Another DICOM fixture');
  const uploads: string[] = [];
  const deps = commandDeps({
    isInputTTY: true,
    prompts: {
      select: async ({ default: domain, message, choices }) => {
        assert.deepEqual(choices, [{ value: 'study' }, { value: 'other' }]);
        assert.equal(message, 'Domain:');
        assert.equal(domain, 'study');
        return domain;
      }
    },
    getFetch: () => async (resource, init) => {
      if (resource === 'login-info/full') {
        return Response.json({
          domains: ['read-only', 'study', 'other'],
          writeDomains: ['study', 'other'],
          defaultDomain: 'study'
        });
      }
      if (resource === 'progress') throw new Error('Progress unavailable');
      assert.equal(resource, 'series/domain/study');
      assert.equal(init?.method, 'POST');
      assert.ok(init?.body instanceof ReadableStream);
      const form = await new Response(init.body, {
        headers: init.headers
      }).formData();
      const files = form.getAll('files');
      assert.equal(files.length, 1);
      const [file] = files;
      assert.ok(file instanceof File);
      if (file.name === 'archive.zip') {
        uploads.push(file.name);
        assert.deepEqual(
          new Uint8Array(await file.arrayBuffer()),
          archiveBytes
        );
        throw new ApiError(
          422,
          {
            imported: 1,
            skipped: [],
            errors: [{ file: 'broken.dcm', reason: 'Invalid DICOM' }]
          },
          resource
        );
      }
      assert.equal(file.name, 'circus-cli-upload.tar.gz');
      const [entry] = await unpackTar(gunzipSync(await file.arrayBuffer()));
      uploads.push(entry.header.name);
      assert.equal(
        new TextDecoder().decode(entry.data),
        entry.header.name === 'sample.dcm'
          ? 'DICOM fixture'
          : 'Another DICOM fixture'
      );
      return Response.json({ imported: 1, skipped: [], errors: [] });
    }
  });

  await runCommand(
    'series',
    seriesImportArgs,
    seriesImport,
    ['-b', '1', loose, archive, extra],
    deps
  );

  assert.deepEqual(uploads, ['sample.dcm', 'archive.zip', 'extra.dcm']);
  assert.match(
    log.mock.calls.flatMap(call => call.arguments).join('\n'),
    /imported 3 file\(s\), failed 1/
  );
  assert.match(
    log.mock.calls.flatMap(call => call.arguments).join('\n'),
    /broken\.dcm: Invalid DICOM/
  );
  assert.equal(process.exitCode, 1);
});

test('downloads the series using the concrete range displayed by the selector', async t => {
  t.mock.method(console, 'log', () => {});
  const outDir = await tempDirectory(t);
  const requests: string[] = [];
  const deps = commandDeps({
    isInputTTY: true,
    prompts: {
      input: async ({ message, default: defaultRange, validate }) => {
        const answer = message.includes('Series UID') ? '1.2.3' : '4:10:1';
        if (message.includes('Image range')) assert.equal(defaultRange, answer);
        assert.ok(validate);
        assert.equal(await validate(answer), true);
        return answer;
      },
      select: async ({ message, choices, default: selection }) => {
        if (message === 'Select a series:')
          return 'uid' as NonNullable<typeof selection>;
        assert.ok(
          choices.some(
            choice =>
              typeof choice === 'object' &&
              choice !== null &&
              'name' in choice &&
              String(choice.name).includes('4:10:1 (7 images)')
          )
        );
        assert.equal(selection, 'submit');
        return selection;
      }
    },
    getFetch: () => async resource => {
      if (resource === 'series/1.2.3') {
        return Response.json({ images: '4-10,20-22', studyUid: '1.2' });
      }
      if (resource === 'progress') throw new Error('Progress unavailable');
      const url = new URL(resource, 'https://example.test/');
      assert.equal(url.pathname, '/series/export-cs-volume');
      assert.equal(url.searchParams.get('series'), '1.2.3:4:10:1');
      assert.equal(url.searchParams.get('compressionFormat'), 'zip');
      requests.push(resource);
      return new Response('Archive fixture');
    }
  });

  await runCommand(
    'series',
    seriesPackForJobArgs,
    seriesPackForJob,
    ['--zip', '-o', outDir],
    deps
  );

  assert.equal(requests.length, 1);
  assert.equal(
    await readFile(join(outDir, '1.2.3.zip'), 'utf8'),
    'Archive fixture'
  );
});

test('extracts all requested volumes together under the first series UID', async t => {
  t.mock.method(console, 'log', () => {});
  const outDir = await tempDirectory(t);
  const deps = commandDeps({
    getFetch: () => async resource => {
      if (resource.startsWith('series/1.'))
        return Response.json({ images: '1-3', studyUid: '1.2' });
      if (resource === 'progress') throw new Error('Progress unavailable');
      const url = new URL(resource, 'https://example.test/');
      assert.equal(url.searchParams.get('series'), '1.2.3:1:3:1,1.2.4:1:3:1');
      assert.equal(url.searchParams.get('compressionFormat'), 'tgz');
      return new Response(
        gzipSync(
          await packTar([
            { header: { name: '0.raw', size: 1 }, body: 'a' },
            { header: { name: '1.raw', size: 1 }, body: 'b' }
          ])
        )
      );
    }
  });
  await runCommand(
    'series',
    seriesPackForJobArgs,
    seriesPackForJob,
    ['-o', outDir, '1.2.3', '1.2.4'],
    deps
  );
  assert.equal(await readFile(join(outDir, '1.2.3', '0.raw'), 'utf8'), 'a');
  assert.equal(await readFile(join(outDir, '1.2.3', '1.raw'), 'utf8'), 'b');
});

test('exports each UID separately and warns only for an implicit partial range', async t => {
  captureExitCode(t);
  t.mock.method(console, 'log', () => {});
  const warnings = t.mock.method(console, 'warn', () => {});
  const errors = t.mock.method(console, 'error', () => {});
  const outDir = await tempDirectory(t);
  const list = join(outDir, 'uids.txt');
  const ids = Array.from({ length: 11 }, (_, i) => '1.2.' + i);
  await writeFile(list, [...ids, '1.3.1', '1.3.2:8:9:1'].join('\n'));
  const downloads: string[] = [];
  const deps = commandDeps({
    getFetch: () => async resource => {
      if (resource === 'progress') throw new Error('Progress unavailable');
      if (resource === 'series/1.2.1') throw new Error('Unavailable');
      if (resource.startsWith('series/1.')) {
        const images = resource.startsWith('series/1.3.') ? '1-4,8-9' : '1-4';
        return Response.json({ images, studyUid: '1.2' });
      }
      const spec = new URL(resource, 'https://example.test/').searchParams.get(
        'series'
      )!;
      downloads.push(spec);
      return new Response(spec);
    }
  });
  await runCommand(
    'series',
    seriesExportArgs,
    seriesExport,
    ['-o', outDir, '--tgz', '--ids-from', list, '--skip-on-error'],
    deps
  );
  assert.equal(downloads.length, 12);
  assert.deepEqual(downloads.slice(-2), ['1.3.1:1:4:1', '1.3.2:8:9:1']);
  assert.equal(
    await readFile(join(outDir, '1.3.1.tar.gz'), 'utf8'),
    '1.3.1:1:4:1'
  );
  assert.equal(warnings.mock.callCount(), 1);
  assert.match(warnings.mock.calls[0].arguments[0], /1\.3\.1.*1–4/);
  assert.match(errors.mock.calls[0].arguments[0], /1\.2\.1.*Unavailable/);
  assert.equal(process.exitCode, 1);
});
