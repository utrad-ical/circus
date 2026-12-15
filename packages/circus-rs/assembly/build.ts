import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import asc from 'assemblyscript/asc';

export async function compileMpr() {
  const { binary, stderr } = await asc.compileString(
    await readFile(new URL('mpr.ts', import.meta.url), 'utf8'),
    { optimizeLevel: 3, runtime: 'stub', enable: ['simd'] }
  );
  if (!binary) throw new Error(stderr.toString());
  return binary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = new URL(
    '../src/browser/image-source/wasm/mpr.base64',
    import.meta.url
  );
  const wasm = Buffer.from(await compileMpr()).toString('base64');
  if ((await readFile(path, 'utf8').catch(() => undefined)) !== wasm)
    await writeFile(path, wasm);
}
