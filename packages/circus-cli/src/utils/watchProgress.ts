import type {
  ProgressCreated,
  ProgressEvent
} from '@utrad-ical/circus-api-schema';
import { readSse } from './readSse.ts';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';

interface ProgressWatcher {
  /** Pass this to the request; undefined if it could not be issued */
  progressId?: string;
  /** Waits for the end of the events, up to `timeoutMs` */
  wait: (timeoutMs: number) => Promise<void>;
  stop: () => void;
}

/**
 * Issues a progress ID and reads its server-sent events.
 * The progress is only for display, so failures are ignored.
 */
const watchProgress = async (
  fetch: AuthorizedFetch,
  onEvent: (event: ProgressEvent) => void
): Promise<ProgressWatcher> => {
  const abortController = new AbortController();
  const stop = () => abortController.abort();
  const noWait = async () => {};
  let progressId: string;
  try {
    const res = await fetch('progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    ({ progressId } = (await res.json()) as ProgressCreated);
  } catch {
    return { stop, wait: noWait };
  }
  const ended = (async () => {
    const res = await fetch(`progress/${progressId}`, {
      signal: abortController.signal
    });
    for await (const { type, data } of readSse(res)) {
      onEvent({ type, ...JSON.parse(data) });
    }
  })().catch(() => {});
  const wait = (timeoutMs: number) =>
    Promise.race([
      ended,
      new Promise<void>(r => setTimeout(r, timeoutMs).unref())
    ]);
  return { progressId, wait, stop };
};

export default watchProgress;
