import {
  autoRunnerPreview,
  autoRunnerSettings,
  autoRunnerUpdate,
  autoRunnerView,
  defaultAutoRunnerSettings,
  seriesCountError,
  type AutoRunnerSettings
} from '@utrad-ical/circus-api-schema';
import { scan } from '../../../auto-runner/scan.ts';
import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import type { Models } from '../../../interface.ts';
import { httpError } from '../../../middleware/errorHandler.ts';

const path = '/admin/auto-runner';
const requiredGlobalPrivilege = 'manageServer';
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const get = defineRoute({
  verb: 'get',
  path,
  requiredGlobalPrivilege,
  response: autoRunnerView,
  description:
    'Returns automatic job registration settings and the server time zone.'
});
const put = defineRoute({
  verb: 'put',
  path,
  requiredGlobalPrivilege,
  request: autoRunnerUpdate,
  response: autoRunnerView,
  description: 'Replaces the automatic job registration settings.'
});
const preview = defineRoute({
  verb: 'post',
  path: path + '/preview',
  requiredGlobalPrivilege,
  request: autoRunnerSettings.refine(
    s => s.rules.length === 1,
    'Preview one rule at a time.'
  ),
  response: autoRunnerPreview,
  description: 'Evaluates one rule as if enabled, without registering any jobs.'
});

const checkPlugins = async (models: Models, settings: AutoRunnerSettings) => {
  for (const rule of settings.rules) {
    const plugin = await models.plugin.findById(rule.pluginId);
    if (!plugin) throw httpError(422, rule.name + ': Unknown plug-in.');
    const error = seriesCountError(plugin.inputs, rule.filters.length);
    if (error) throw httpError(422, rule.name + ': ' + error);
  }
};

export default defineRouteGroup({
  name: 'Auto Runner',
  routes: [
    route(get, ({ models }) => async (_, json) => {
      const config = await models.autoRunner.findById('settings');
      return json({
        settings: config?.settings ?? defaultAutoRunnerSettings(),
        version: config?.version ?? 0,
        timeZone
      });
    }),
    route(put, ({ transactionManager }) => async (ctx, json) => {
      const { settings, version } = ctx.req.valid('json');
      await transactionManager.withTransaction(async models => {
        const config = await models.autoRunner.findById('settings');
        if ((config?.version ?? 0) !== version)
          throw httpError(409, 'Settings have changed. Reload before saving.');
        await checkPlugins(models, settings);
        await models.autoRunner.upsert('settings', {
          settings,
          version: version + 1
        });
      });
      return json({ settings, version: version + 1, timeZone });
    }),
    route(preview, deps => async (ctx, json) => {
      const settings = ctx.req.valid('json');
      await checkPlugins(deps.models, settings);
      return json(
        await scan(deps, settings, {
          previewDomains: ctx.var.userPrivileges.domains
        })
      );
    })
  ]
});
