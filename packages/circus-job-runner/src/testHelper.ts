import { packTar } from 'modern-tar';
import { createApp } from './app.ts';
import type { Runner } from './runner.ts';

export const input = () =>
  packTar(
    ['0.mhd', '0.raw', '0.json'].map(name => ({
      header: { name, size: 2, type: 'file' as const },
      body: '{}'
    }))
  );

export const client = (runner: Runner) => {
  const app = createApp(runner, 'runner-test');
  const request = (url: string, init?: RequestInit) =>
    app.request(url, {
      ...init,
      headers: { Authorization: 'Bearer runner-test', ...init?.headers }
    });
  const submit = async (
    id: string,
    pluginId: string,
    body?: Uint8Array<ArrayBuffer>
  ) =>
    request('/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-tar',
        'X-Request-ID': id,
        'X-Plugin-ID': pluginId
      },
      body: body ?? (await input())
    });
  return { app, request, submit };
};
