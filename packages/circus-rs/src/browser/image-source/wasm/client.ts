import type { Command, Request, Response } from './protocol.ts';

// One worker across all series and viewports. A volume lives as long as its
// progressive loader, including the short reuse period between pages.
class MprWorker {
  private worker = new Worker(new URL('./mpr-worker.ts', import.meta.url), {
    type: 'module',
    name: 'CIRCUS MPR'
  });
  private pending = new Map<
    number,
    {
      resolve: (value: ArrayBuffer | undefined) => void;
      reject: (error: Error) => void;
    }
  >();
  private nextId = 0;
  private count = 0;
  private failure?: Error;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const task = this.pending.get(data.id);
      if (!task) return;
      this.pending.delete(data.id);
      if (data.error) task.reject(new Error(data.error));
      else task.resolve(data.buffer);
    };
    this.worker.onerror = event =>
      this.stop(new Error(event.message || 'MPR worker failed to start.'));
    this.worker.onmessageerror = () =>
      this.stop(new Error('Invalid MPR worker message.'));
  }

  private stop(error: Error) {
    if (shared === this) shared = undefined;
    this.failure = error;
    this.worker.terminate();
    for (const task of this.pending.values()) task.reject(error);
    this.pending.clear();
  }

  acquire() {
    const volume = ++this.nextId;
    this.count++;
    const send = (command: Command) => {
      if (this.failure)
        return Promise.reject<ArrayBuffer | undefined>(this.failure);
      const message: Request = { ...command, volume, id: ++this.nextId };
      return new Promise<ArrayBuffer | undefined>((resolve, reject) => {
        this.worker.postMessage(
          message,
          command.type === 'slice' ? [command.buffer] : []
        );
        this.pending.set(message.id, { resolve, reject });
      });
    };
    const release = () => {
      if (--this.count === 0) this.stop(new Error('MPR worker closed.'));
      else if (!this.failure)
        this.worker.postMessage({
          type: 'close',
          volume,
          id: 0
        } satisfies Request);
    };
    return { send, release };
  }
}

let shared: MprWorker | undefined;
export const acquireVolume = () => (shared ??= new MprWorker()).acquire();
