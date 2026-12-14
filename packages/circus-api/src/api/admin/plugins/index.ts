import fs from 'node:fs/promises';
import path from 'node:path';
import { httpError } from '../../../middleware/errorHandler.ts';
import { JobError, Unavailable } from '../../../job-manager/runnerClient.ts';
import { extractArchive } from '../../../job-manager/jobFiles.ts';
import type { Models } from '../../../interface.ts';
import { z } from 'zod';
import performSearch, { extractFilter } from '../../performSearch.ts';
import { mongoFilter } from '../../../schemas/mongoFilter.ts';
import { validatedPluginInputs } from '@utrad-ical/circus-api-schema';
import type { RunnerPlugin } from '@utrad-ical/circus-api-schema/job-runner';
import type { Deps, RouteMiddleware } from '../../../typings/middlewares.ts';
import type * as routes from './routes.ts';

// A single API process owns registration and edits. Check uniqueness and
// write together, without holding up other edits during image downloads.
let pendingWrite = Promise.resolve();
function writePlugin(write: () => Promise<void>) {
  const result = pendingWrite.then(write);
  pendingWrite = result.catch(() => {});
  return result;
}

async function checkName(
  models: Models,
  pluginId: string,
  pluginName: string,
  version: string
) {
  const existing = await models.plugin.findAll({
    pluginName,
    version,
    pluginId: { $ne: pluginId }
  });
  if (existing.length)
    throw httpError(
      409,
      'A plug-in with this name and version is already registered.'
    );
}

export const handlePatch: RouteMiddleware<typeof routes.patchPlugin> = ({
  models
}) => {
  return async ctx => {
    const pluginId = ctx.req.param().pluginId;
    const patch = ctx.req.valid('json');
    await writePlugin(async () => {
      const current = await models.plugin.findByIdOrFail(pluginId);
      await checkName(
        models,
        pluginId,
        patch.pluginName ?? current.pluginName,
        patch.version ?? current.version
      );
      await models.plugin.modifyOne(pluginId, patch);
    });
    return ctx.body(null, 204);
  };
};

export const handleRunnerPatch: RouteMiddleware<
  typeof routes.patchRunnerPlugin
> =
  ({ models, jobManager }) =>
  async ctx => {
    const { pluginId, runnerId } = ctx.req.param();
    const { enabled, confirmDisableLast } = ctx.req.valid('json');
    await writePlugin(async () => {
      const matching = jobManager
        .runners()
        .filter(r => r.plugins.some(p => p.pluginId === pluginId));
      if (!matching.some(r => r.id === runnerId))
        throw httpError(404, 'This runner does not provide the plug-in.');
      const plugin = await models.plugin.findByIdOrFail(pluginId);
      const disabled = new Set(plugin.disabledRunnerIds);
      if (enabled === !disabled.has(runnerId)) return;
      if (
        !enabled &&
        !confirmDisableLast &&
        matching.every(r => r.id === runnerId || disabled.has(r.id))
      )
        throw httpError(
          409,
          'This is the last enabled runner for this plug-in.'
        );
      if (enabled) disabled.delete(runnerId);
      else disabled.add(runnerId);
      const disabledRunnerIds = [...disabled];
      await models.plugin.modifyOne(pluginId, { disabledRunnerIds });
      jobManager.setDisabledRunners(pluginId, disabledRunnerIds);
    });
    return ctx.body(null, 204);
  };

const pluginFilter = mongoFilter({ type: z.enum(['CAD']) });

export const handleSearch: RouteMiddleware<typeof routes.searchPlugins> = ({
  models
}) => {
  return async (ctx, json) => {
    const filter = extractFilter(ctx, pluginFilter);
    return json(
      await performSearch(models.plugin, filter, ctx, {
        defaultSort: { pluginId: 1 },
        allowUnlimited: true
      })
    );
  };
};

async function withPluginFiles(
  { pluginCachePath, jobManager }: Deps,
  pluginId: string,
  save: (tmp: string, manifest: RunnerPlugin['manifest']) => Promise<void>
) {
  await fs.mkdir(pluginCachePath, { recursive: true });
  const tmp = await fs.mkdtemp(path.join(pluginCachePath, '.register-'));
  try {
    const displays = path.join(tmp, 'displays');
    const manifest = await jobManager.loadPlugin(pluginId, async body => {
      await fs.mkdir(displays);
      try {
        await extractArchive(body, displays, undefined, true);
      } catch (error) {
        // A retry from another runner must start with an empty directory.
        await fs.rm(displays, { recursive: true, force: true });
        throw error;
      }
    });
    if (!manifest)
      throw httpError(404, 'No available runner provides this image.');
    await save(tmp, manifest);
  } catch (error) {
    if (error instanceof Unavailable)
      throw httpError(503, 'Could not retrieve plug-in files from any runner.');
    if (error instanceof JobError)
      throw httpError(422, 'Invalid custom display archive.');
    throw error;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

export const handlePost: RouteMiddleware<typeof routes.postPlugin> = deps => {
  const { models, pluginCachePath } = deps;
  return async ctx => {
    const { pluginId } = ctx.req.valid('json');
    if (await models.plugin.findById(pluginId))
      throw httpError(409, 'This image is already registered.');
    await withPluginFiles(deps, pluginId, async (tmp, manifest) => {
      const {
        pluginName,
        version,
        description = '',
        icon,
        displayStrategy = []
      } = manifest;

      const inputs = validatedPluginInputs
        .optional()
        .safeParse(manifest.inputs);
      if (!inputs.success)
        throw httpError(
          422,
          'Invalid plug-in inputs: ' + inputs.error.issues[0].message
        );
      const dir = path.join(pluginCachePath, pluginId);
      await fs.writeFile(
        path.join(tmp, 'plugin.json'),
        JSON.stringify(manifest)
      );
      await writePlugin(async () => {
        if (await models.plugin.findById(pluginId))
          throw httpError(409, 'This image is already registered.');
        await checkName(models, pluginId, pluginName, version);
        await fs.rename(tmp, dir);
        try {
          await models.plugin.insert({
            type: 'CAD',
            pluginId,
            pluginName,
            version,
            description,
            icon: icon ?? {
              glyph: 'calc',
              color: '#ffffff',
              backgroundColor: '#008800'
            },
            ...(inputs.data && { inputs: inputs.data }),
            displayStrategy
          });
        } catch (error) {
          await fs.rm(dir, { recursive: true, force: true });
          throw error;
        }
      });
    });
    return ctx.body(null, 201);
  };
};

export const handleRefreshDisplays: RouteMiddleware<
  typeof routes.refreshDisplays
> = deps => async ctx => {
  const { pluginId } = await deps.models.plugin.findByIdOrFail(
    ctx.req.param().pluginId
  );
  await withPluginFiles(deps, pluginId, async tmp => {
    const incoming = path.join(tmp, 'displays');
    const entry = await fs
      .stat(path.join(incoming, 'remoteEntry.js'))
      .catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    if (!entry?.isFile() || !entry.size)
      throw httpError(422, 'The image has no custom display entry point.');
    const dir = path.join(deps.pluginCachePath, pluginId);
    const current = path.join(dir, 'displays');
    const previous = tmp + '-previous';
    await writePlugin(async () => {
      await fs.mkdir(dir, { recursive: true });
      const backedUp = await fs.rename(current, previous).then(
        () => true,
        error => {
          if (error.code !== 'ENOENT') throw error;
          return false;
        }
      );
      try {
        await fs.rename(incoming, current);
      } catch (error) {
        if (backedUp) await fs.rename(previous, current);
        throw error;
      }
      if (backedUp) await fs.rm(previous, { recursive: true, force: true });
    });
  });
  return ctx.body(null, 204);
};
