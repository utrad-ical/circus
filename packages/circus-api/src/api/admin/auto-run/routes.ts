import {
  autoRuleDoc,
  autoRuleCreate,
  autoRulePatch,
  autoRunPreview,
  autoRunPreviewRequest,
  autoRunUpdate,
  autoRunView,
  seriesCountError,
  type AutoRuleCreate
} from '@utrad-ical/circus-api-schema';
import { scan } from '../../../auto-run/scan.ts';
import { readSettings, settingsKey } from '../../../auto-run/settings.ts';
import { defineRoute, defineRouteGroup, route } from '../../../defineRoute.ts';
import type { Models } from '../../../interface.ts';
import { httpError } from '../../../middleware/errorHandler.ts';
import generateUniqueId from '../../../utils/generateUniqueId.ts';
import { searchResultOf } from '../../../schemas/derive.ts';
import performSearch from '../../performSearch.ts';

const path = '/admin/auto-run';
const rules = '/admin/auto-run-rules';
const item = '/admin/auto-run-rules/:ruleId';
const requiredGlobalPrivilege = 'manageServer';
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const get = defineRoute({
  verb: 'get',
  path,
  requiredGlobalPrivilege,
  response: autoRunView,
  description: 'Returns global registration settings and the server time zone.'
});
const put = defineRoute({
  verb: 'put',
  path,
  requiredGlobalPrivilege,
  request: autoRunUpdate,
  response: autoRunView,
  description: 'Updates the global registration settings.'
});
const preview = defineRoute({
  verb: 'post',
  path: path + '/preview',
  requiredGlobalPrivilege,
  request: autoRunPreviewRequest,
  response: autoRunPreview,
  description: 'Evaluates one rule as if enabled, without registering any jobs.'
});
const listRules = defineRoute({
  verb: 'get',
  path: rules,
  requiredGlobalPrivilege,
  response: searchResultOf(autoRuleDoc),
  description: 'Lists automatic job registration rules.'
});
const getRule = defineRoute({
  verb: 'get',
  path: item,
  requiredGlobalPrivilege,
  response: autoRuleDoc,
  description: 'Retrieves one registration rule.'
});
const postRule = defineRoute({
  verb: 'post',
  path: rules,
  requiredGlobalPrivilege,
  request: autoRuleCreate,
  response: autoRuleDoc.pick({ ruleId: true }),
  description: 'Creates a registration rule.'
});
const patchRule = defineRoute({
  verb: 'patch',
  path: item,
  requiredGlobalPrivilege,
  request: autoRulePatch,
  description: 'Updates a registration rule.'
});
const deleteRule = defineRoute({
  verb: 'delete',
  path: item,
  requiredGlobalPrivilege,
  request: autoRuleDoc.pick({ updatedAt: true }),
  description: 'Removes a registration rule. Existing jobs are unaffected.'
});

const checkPlugin = async (models: Models, rule: AutoRuleCreate) => {
  const plugin = await models.plugin.findById(rule.pluginId);
  if (!plugin) throw httpError(422, 'Unknown plug-in.');
  const error = seriesCountError(plugin.inputs, rule.filters.length);
  if (error) throw httpError(422, error);
};

const checkTimestamp = (current: Date | null, expected: Date | null) => {
  if (current?.getTime() !== expected?.getTime())
    throw httpError(409, 'The settings have changed. Reload before saving.');
};

export default defineRouteGroup({
  internal: true,
  name: 'Auto Run',
  routes: [
    route(
      get,
      ({ models }) =>
        async (_, json) =>
          json({ ...(await readSettings(models)), timeZone })
    ),
    route(put, ({ transactionManager }) => async (ctx, json) => {
      const { settings, updatedAt } = ctx.req.valid('json');
      const saved = await transactionManager.withTransaction(async models => {
        const param = await models.serverParam.findById(settingsKey);
        checkTimestamp(param?.updatedAt ?? null, updatedAt);
        if (param)
          await models.serverParam.modifyOne(settingsKey, { value: settings });
        else
          await models.serverParam.insert({
            key: settingsKey,
            value: settings
          });
        return readSettings(models);
      });
      return json({ ...saved, timeZone });
    }),
    route(
      listRules,
      ({ models }) =>
        async (ctx, json) =>
          json(
            await performSearch(models.autoRunRule, {}, ctx, {
              defaultSort: { ruleId: 1 },
              allowUnlimited: true
            })
          )
    ),
    route(
      getRule,
      ({ models }) =>
        async (ctx, json) =>
          json(await models.autoRunRule.findByIdOrFail(ctx.req.param('ruleId')))
    ),
    route(postRule, ({ models }) => async (ctx, json) => {
      const rule = ctx.req.valid('json');
      await checkPlugin(models, rule);
      const ruleId = generateUniqueId();
      await models.autoRunRule.insert({ ...rule, ruleId });
      return json({ ruleId }, 201);
    }),
    route(patchRule, ({ transactionManager }) => async ctx => {
      const ruleId = ctx.req.param('ruleId');
      const { updatedAt, ...changes } = ctx.req.valid('json');
      await transactionManager.withTransaction(async models => {
        const current = await models.autoRunRule.findByIdOrFail(ruleId);
        checkTimestamp(current.updatedAt, updatedAt);
        await checkPlugin(models, { ...current, ...changes });
        await models.autoRunRule.modifyOne(ruleId, changes);
      });
      return ctx.body(null, 204);
    }),
    route(deleteRule, ({ models }) => async ctx => {
      const ruleId = ctx.req.param('ruleId');
      const { updatedAt } = ctx.req.valid('json');
      const result = await models.autoRunRule.deleteOne({ ruleId, updatedAt });
      if (!result.deletedCount)
        throw httpError(
          409,
          'The rule has changed or was removed. Reload before deleting.'
        );
      return ctx.body(null, 204);
    }),
    route(preview, deps => async (ctx, json) => {
      const { settings, rule, ruleId } = ctx.req.valid('json');
      await checkPlugin(deps.models, rule);
      return json(
        await scan(deps, settings, {
          rule: { ...rule, ruleId },
          previewDomains: ctx.var.userPrivileges.domains
        })
      );
    })
  ]
});
