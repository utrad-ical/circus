import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { packTar, type TarEntry } from 'modern-tar';
import { jobFiles } from './jobFiles.ts';
import { JobError, Unavailable } from './runnerClient.ts';

test('rejects unsafe result archives and protects the API log', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'circus-results-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const files = await jobFiles(base, 'test', 'request');
  await files.note('protected');
  const file = (name: string): TarEntry => ({
    header: { name, type: 'file', size: 2 },
    body: '{}'
  });
  const main = file('results.json');
  const bad: TarEntry[] = [
    file('../test/job-log.jsonl'),
    file('job-log.jsonl'),
    file('plugin-log.txt'),
    file('/escape'),
    file('dir/../file'),
    file('dir\\file'),
    main,
    { header: { type: 'symlink', name: 'link', size: 0, linkname: '../test' } },
    {
      header: { type: 'link', name: 'hard', size: 0, linkname: 'results.json' }
    }
  ];
  for (const entry of bad) {
    const bytes = await packTar([main, entry]);
    await assert.rejects(files.extract(new Response(bytes).body!), JobError);
  }
  const complete = await packTar([main, file('nested/mask.raw')]);
  for (const end of [513, 1024, complete.length - 512]) {
    await assert.rejects(
      files.extract(new Response(complete.slice(0, end)).body!),
      Unavailable
    );
  }
  await files.clear();
  const final = path.join(base, 'test');
  assert.deepEqual(await fs.readdir(final), ['job-log.jsonl']);
  assert.match(
    await fs.readFile(path.join(final, 'job-log.jsonl'), 'utf8'),
    /protected/
  );
});
