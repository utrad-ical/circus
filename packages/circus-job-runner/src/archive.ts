import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createTarDecoder } from 'modern-tar';
import { packTar } from 'modern-tar/fs';

// Only the flat, numbered files emitted by the voxel dumper are valid input.
export const receiveInput = async (
  source: ReadableStream<Uint8Array>,
  dir: string
) => {
  const entries = source.pipeThrough(createTarDecoder({ strict: true }));
  const files = new Set<string>();
  for await (const { header, body } of entries) {
    const { type, name } = header;
    if (
      type !== 'file' ||
      !/^(0|[1-9]\d*)\.(raw|mhd|json)$/.test(name) ||
      files.has(name)
    ) {
      throw new Error('Unexpected CAD input entry');
    }
    files.add(name);
    await pipeline(
      body,
      createWriteStream(path.join(dir, name), { flags: 'wx' })
    );
  }
  if (!files.size || files.size % 3) throw new Error('Incomplete CAD input');
  for (let i = 0; i < files.size / 3; i++) {
    for (const ext of ['mhd', 'raw', 'json']) {
      if (!files.has(`${i}.${ext}`)) throw new Error('Incomplete CAD input');
    }
  }
};

export const resultArchive = (dir: string) =>
  Readable.toWeb(
    packTar(dir, {
      filter: (_, stat) => {
        if (!stat.isFile() && !stat.isDirectory())
          throw new Error('Invalid CAD output entry');
        return true;
      }
    })
  ) as ReadableStream<Uint8Array>;
