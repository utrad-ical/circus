import Docker from 'dockerode';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createTarDecoder } from 'modern-tar';
import { createNullLogger, type Logger } from '@utrad-ical/circus-lib';
import {
  imageId,
  runnerPlugin,
  type RunnerPlugin,
  type RunnerPluginError
} from '@utrad-ical/circus-api-schema/job-runner';
import type { PluginConfig, RunnerConfig } from './config.ts';
import { readDockerLogs, type Output } from './dockerLogs.ts';

const owner = 'net.circus-project.runner-id';
const request = 'net.circus-project.request-id';

type Inspection = RunnerPlugin | Omit<RunnerPluginError, 'image'>;

export interface Engine {
  inspect: (image: string) => Promise<Inspection>;
  displays: (pluginId: string) => Promise<ReadableStream<Uint8Array> | null>;
  cleanup: () => Promise<void>;
  ping: () => Promise<void>;
  run: (job: {
    requestId: string;
    pluginId: string;
    options: PluginConfig;
    signal: AbortSignal;
    write: Output;
  }) => Promise<number>;
}

export const gpuRequests = (
  gpus: PluginConfig['gpus']
): Docker.DeviceRequest[] => {
  if (!gpus) return [];
  return [
    {
      Driver: 'nvidia',
      Capabilities: [['gpu']],
      ...(gpus === 'all' ? { Count: -1 } : { DeviceIDs: gpus.map(String) })
    }
  ];
};

const missingOn404 = (err: unknown) => {
  if ((err as { statusCode?: number })?.statusCode === 404) return null;
  throw err;
};

const readManifest = async (
  container: Docker.Container,
  pluginId: string
): Promise<Inspection> => {
  const stream = await container
    .getArchive({ path: '/plugin.json' })
    .catch(missingOn404);
  if (!stream)
    return {
      pluginId,
      code: 'manifest_missing',
      message: 'No /plugin.json in this image.'
    };
  const source = Readable.toWeb(
    stream as Readable
  ) as ReadableStream<Uint8Array>;
  const entries = source.pipeThrough(createTarDecoder());
  let manifest: unknown;
  for await (const { header, body } of entries) {
    if (
      header.type !== 'file' ||
      header.name !== 'plugin.json' ||
      header.size > 1024 * 1024
    )
      return {
        pluginId,
        code: 'manifest_invalid',
        message: 'Expected a regular /plugin.json file up to 1 MiB.'
      };
    try {
      manifest = await new Response(body).json();
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      return {
        pluginId,
        code: 'manifest_invalid',
        message: 'Invalid JSON in /plugin.json.'
      };
    }
  }
  const result = runnerPlugin.safeParse({ pluginId, manifest });
  if (result.success) return result.data;
  const field = result.error.issues[0].path.slice(1).join('.');
  return {
    pluginId,
    code: 'manifest_invalid',
    message: field
      ? `Invalid or missing field in /plugin.json: ${field}.`
      : 'Invalid /plugin.json.'
  };
};

const remove = async (container: Docker.Container) => {
  await container.remove({ force: true, v: true }).catch(missingOn404);
};

export const dockerEngine = (
  config: RunnerConfig,
  logger: Logger = createNullLogger()
): Engine => {
  let client: Docker | undefined;
  const docker = () => (client ??= new Docker());
  const labels = { [owner]: config.id };
  const forFiles = (id: string) =>
    docker().createContainer({
      Image: 'sha256:' + id,
      Labels: labels,
      NetworkDisabled: true
    });
  return {
    async ping() {
      await docker().ping();
    },
    async cleanup() {
      const containers = await docker().listContainers({
        all: true,
        filters: { label: [`${owner}=${config.id}`] }
      });
      for (const info of containers) {
        if (info.Labels[owner] === config.id)
          await remove(docker().getContainer(info.Id));
      }
    },
    async inspect(image) {
      const info = await docker().getImage(image).inspect().catch(missingOn404);
      if (!info)
        return { code: 'image_not_found', message: 'Docker image not found.' };
      const pluginId = imageId.parse(info.Id.replace(/^sha256:/, ''));
      let container: Docker.Container | undefined;
      try {
        container = await forFiles(pluginId);
        return await readManifest(container, pluginId);
      } catch (err) {
        logger.warn({ err, pluginId }, 'Could not read the CAD manifest');
        return {
          pluginId,
          code: 'inspection_failed',
          message: 'Could not read /plugin.json from this image.'
        };
      } finally {
        if (container) await remove(container);
      }
    },
    async displays(pluginId) {
      const container = await forFiles(pluginId);
      try {
        const stream = (await container.getArchive({
          path: '/displays/.'
        })) as Readable;
        stream.once('close', () => {
          void remove(container).catch(err =>
            logger.warn({ err, pluginId }, 'Failed to remove display container')
          );
        });
        return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
      } catch (error) {
        await remove(container);
        if ((error as { statusCode?: number }).statusCode === 404) return null;
        throw error;
      }
    },
    async run({ requestId, pluginId, options, signal, write }) {
      const root = path.join(
        config.hostWorkDir ?? config.workDir,
        config.id,
        'run-' + requestId
      );
      const container = await docker().createContainer({
        Image: 'sha256:' + pluginId,
        Labels: { ...labels, [request]: requestId },
        NetworkDisabled: true,
        User: `${process.getuid!()}:${process.getgid!()}`,
        Tty: false,
        HostConfig: {
          NetworkMode: 'none',
          Mounts: ['in', 'out'].map(name => ({
            Type: 'bind',
            Source: path.join(root, name),
            Target: '/circus/' + name,
            ReadOnly: name === 'in'
          })),
          DeviceRequests: gpuRequests(options.gpus)
        }
      });
      const stop = () => {
        void container
          .stop({ t: 3 })
          .catch(async () => {
            // If a stop fails, never report a cancellation until wait confirms exit.
            await container.kill();
          })
          .catch(err =>
            logger.error(
              { err, requestId, pluginId },
              'Failed to stop CAD container'
            )
          );
      };
      try {
        signal.throwIfAborted();
        const stream = await container.attach({
          stream: true,
          stdout: true,
          stderr: true
        });
        const logs = readDockerLogs(stream as AsyncIterable<Buffer>, write);
        // If start fails the stream can close before the cleanup completes.
        logs.catch(() => {});
        await container.start();
        signal.addEventListener('abort', stop, { once: true });
        if (signal.aborted) stop();
        const [exit] = await Promise.all([container.wait(), logs]);
        return exit.StatusCode;
      } finally {
        signal.removeEventListener('abort', stop);
        await remove(container);
      }
    }
  };
};
