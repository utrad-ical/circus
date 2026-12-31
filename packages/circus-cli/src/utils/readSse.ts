// Both CIRCUS streams use one or more data lines per event. Keep the last
// partial event out of the consumer until its terminating blank line arrives.
export const readSse = async function* (
  response: Response,
  onHeartbeat?: () => void
) {
  if (
    !response.body ||
    !response.headers.get('content-type')?.startsWith('text/event-stream')
  )
    throw new Error('Expected an event stream.');
  const decoder = new TextDecoder();
  let buffer = '';
  let type = 'message';
  let id = '';
  let data: string[] = [];
  for await (const bytes of response.body) {
    buffer += decoder.decode(bytes, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/, '');
      buffer = buffer.slice(end + 1);
      if (!line) {
        if (data.length) yield { type, id, data: data.join('\n') };
        type = 'message';
        data = [];
      } else if (line === ': keep-alive') onHeartbeat?.();
      else if (line.startsWith('event:')) type = line.slice(6).trim();
      else if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('data:'))
        data.push(line.slice(5).replace(/^ /, ''));
    }
  }
};
