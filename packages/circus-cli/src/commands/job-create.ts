import type {
  PluginJobCreate,
  PluginJobCreated
} from '@utrad-ical/circus-api-schema';
import getCreationInputs from '../utils/getCreationInputs.ts';
import { watchJob } from './job-watch.ts';
import type { CommandAction, Prompts } from './CommandAction.ts';

interface Options {
  plugin?: string;
  priority?: number;
  watch?: boolean;
}

const isDuplicateJobError = (error: unknown) => {
  if (
    !(error instanceof Error) ||
    !('status' in error) ||
    error.status !== 400 ||
    !('body' in error) ||
    typeof error.body !== 'string'
  ) {
    return false;
  }
  try {
    return (
      JSON.parse(error.body)?.error ===
      'There is a duplicate job that is already registered.'
    );
  } catch {
    return false;
  }
};

// Keep stdout usable for job=$(circus-cli job create --watch ...).
const watchPrompts = (prompts: Prompts): Prompts => {
  const context = { output: process.stderr };
  return {
    ...prompts,
    input: options => prompts.input(options, context),
    select: options => prompts.select(options, context),
    confirm: options => prompts.confirm(options, context),
    log: console.error
  };
};

const action: CommandAction = deps => {
  return async (args: string[], { plugin, priority, watch }: Options) => {
    const prompts = watch ? watchPrompts(deps.prompts) : deps.prompts;
    const input = await getCreationInputs({ ...deps, prompts }, args, {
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
      fetch('plugin-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

    let res: Response;
    try {
      res = await register(request);
    } catch (error) {
      if (!interactive || !isDuplicateJobError(error)) throw error;
      const confirmed = await prompts.confirm({
        message: 'A duplicate job already exists. Register this job anyway?',
        default: false
      });
      if (!confirmed) {
        (prompts.log ?? console.log)('Canceled.');
        return;
      }
      res = await register({ ...request, force: true });
    }
    const { jobId } = (await res.json()) as PluginJobCreated;
    console.log(jobId);
    if (watch) await watchJob(fetch, jobId, process.stderr);
  };
};

export default action;
