import { StringDecoder } from 'node:string_decoder';

export type Output = (type: 'stdout' | 'stderr', message: string) => void;

// Docker's non-TTY attach stream uses 8-byte headers. Both the header and
// a UTF-8 character may span reads, even across frames on different channels.
export const readDockerLogs = async (
  stream: AsyncIterable<Buffer>,
  write: Output
) => {
  const channels = { stdout: new StringDecoder(), stderr: new StringDecoder() };
  const header = Buffer.alloc(8);
  let offset = 0;
  let remaining = 0;
  let channel: keyof typeof channels = 'stdout';
  for await (const chunk of stream) {
    let pos = 0;
    while (pos < chunk.length) {
      if (!remaining) {
        const n = chunk.copy(header, offset, pos);
        offset += n;
        pos += n;
        if (offset < 8) continue;
        offset = 0;
        if (header[0] !== 1 && header[0] !== 2)
          throw new Error('Invalid Docker stream');
        channel = header[0] === 1 ? 'stdout' : 'stderr';
        remaining = header.readUInt32BE(4);
      }
      const size = Math.min(remaining, chunk.length - pos);
      const text = channels[channel].write(chunk.subarray(pos, pos + size));
      if (text) write(channel, text);
      pos += size;
      remaining -= size;
    }
  }
  if (remaining || offset) throw new Error('Incomplete Docker stream');
  for (const type of ['stdout', 'stderr'] as const) {
    const tail = channels[type].end();
    if (tail) write(type, tail);
  }
};
