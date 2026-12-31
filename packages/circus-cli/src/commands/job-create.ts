import { create } from '../utils/api.ts';
import { ApiError } from '../utils/createAuthorizedFetch.ts';
import {
  type PluginJobCreate,
  pluginJobCreated
} from '@utrad-ical/circus-api-schema';
import getCreationInputs from '../utils/getCreationInputs.ts';
import { watchJob } from './job-watch.ts';
import type { CommandAction } from './CommandAction.ts';

interface Options {
  plugin?: string;
  priority?: number;
  watch?: boolean;
}

const action: CommandAction = deps => {
  return async (args: string[], { plugin, priority, watch }: Options) => {
    const input = await getCreationInputs(deps, args, {
      target: plugin,
      option: '--plugin',
      label: 'Plug-in',
      submitLabel: 'Register job',
      getTargets: ({ accessiblePlugins }) =>
        accessiblePlugins
          .filter(({ roles }) => roles.includes('executePlugin'))
          .map(({ pluginId, plugin }) => ({
            id: pluginId,
            name: plugin.pluginName,
            label: `${plugin.pluginName} v${plugin.version}`
          }))
    });
    if (!input) return;

    const { fetch, targetId, series, interactive } = input;
    const request: PluginJobCreate = { pluginId: targetId, series, priority };
    const register = (body: PluginJobCreate) =>
      create(fetch, 'plugin-jobs', body, pluginJobCreated);

    let jobId: string;
    try {
      ({ jobId } = await register(request));
    } catch (error) {
      if (
        !interactive ||
        !(error instanceof ApiError) ||
        error.code !== 'DUPLICATE_JOB'
      )
        throw error;
      const confirmed = await deps.prompts.confirm({
        message: 'A duplicate job already exists. Register this job anyway?',
        default: false
      });
      if (!confirmed) {
        console.error('Canceled.');
        return;
      }
      ({ jobId } = await register({ ...request, force: true }));
    }
    console.log(jobId);
    if (watch) await watchJob(fetch, jobId, process.stderr);
  };
};

export default action;
