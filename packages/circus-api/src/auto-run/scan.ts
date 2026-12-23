import { isDeepStrictEqual } from 'node:util';
import {
  type AutoRuleCreate,
  type AutoRunPreview,
  type AutoRunSettings,
  type ExecutableTime,
  autoRunUser,
  compileInputFilter,
  inputFields,
  inputFilterAt,
  seriesCountError
} from '@utrad-ical/circus-api-schema';
import {
  enqueueJob,
  prepareJobInputs
} from '../api/plugin-jobs/createPluginJob.ts';
import type { Models, ModelEntries } from '../interface.ts';
import { settingsKey } from './settings.ts';
import type { Deps } from '../typings/middlewares.ts';

export type AutoRunDeps = Pick<
  Deps,
  | 'models'
  | 'database'
  | 'transactionManager'
  | 'seriesOrientationResolver'
  | 'logger'
> & {
  jobManager: Pick<Deps['jobManager'], 'canRegister'>;
};

export const withinTime = (time: ExecutableTime, now: Date) => {
  if (!time.enabled) return true;
  const { start, end, weekdays } = time;
  const hhmm = now.toTimeString().slice(0, 5);
  const day = now.getDay();
  // The part after midnight belongs to the weekday on which the window opened.
  if (end < start && hhmm < end) return weekdays.includes((day + 6) % 7);
  return (
    weekdays.includes(day) &&
    (start === end || (hhmm >= start && (end < start || hhmm < end)))
  );
};

const seriesProjection = Object.fromEntries(
  [
    'seriesUid',
    'studyUid',
    'updatedAt',
    'seriesDate',
    'images',
    ...Object.keys(inputFields)
  ].map(k => [k, 1])
);
type Candidate = Pick<
  ModelEntries['series'],
  | 'seriesUid'
  | 'studyUid'
  | 'seriesDate'
  | 'images'
  | Exclude<keyof typeof inputFields, 'imageCount' | 'inputImageCount'>
> & { updatedAt: Date };

type ScanRule = AutoRuleCreate & { ruleId?: string; updatedAt?: Date };

const inputMatchers = (rule: AutoRuleCreate, plugin: ModelEntries['plugin']) =>
  rule.filters.map((text, index) => {
    const filter = compileInputFilter(text);
    const required = compileInputFilter(inputFilterAt(plugin.inputs, index));
    return (s: Candidate) => filter(s, 'auto') && required(s, 'auto');
  });

const minute = 60_000;

const selectInputs = async (
  models: Models,
  primary: Candidate,
  matches: ReturnType<typeof inputMatchers>,
  settledBy: number
) => {
  const selected = [primary];
  if (matches.length === 1) return selected;
  const study: Candidate[] = await models.series.aggregate([
    { $match: { studyUid: primary.studyUid, domain: primary.domain } },
    { $project: seriesProjection }
  ]);
  if (study.some(s => s.updatedAt.getTime() > settledBy))
    return 'Waiting for study';
  for (let i = 1; i < matches.length; i++) {
    const candidates = study.filter(
      s => s.seriesUid !== primary.seriesUid && matches[i](s)
    );
    if (!candidates.length) return 'No match for Series #' + i;
    if (candidates.length > 1) return 'Multiple matches for Series #' + i;
    const [next] = candidates;
    if (selected.some(s => s.seriesUid === next.seriesUid))
      return 'Repeated input series';
    selected.push(next);
  }
  return selected;
};

const evaluate = async (
  deps: AutoRunDeps,
  models: Models,
  settings: AutoRunSettings,
  rule: ScanRule,
  primary: Candidate,
  now: Date,
  settingsUpdatedAt?: Date
) => {
  const { ruleId, pluginId, priority, maxRetries } = rule;
  const { seriesUid, seriesDate, domain } = primary;
  const timestamp = now.getTime();
  if (!withinTime(settings.time, now) || !withinTime(rule.time, now))
    return 'Outside registration hours';
  const hours = settings.maxAcquisitionAgeHours;
  if (
    hours !== null &&
    (!seriesDate ||
      seriesDate.getTime() > timestamp ||
      timestamp - seriesDate.getTime() > hours * 60 * minute)
  )
    return 'Outside acquisition window or unknown date';
  const settledBy = timestamp - settings.waitMinutes * minute;
  if (primary.updatedAt.getTime() > settledBy) return 'Waiting for series';
  if (timestamp - primary.updatedAt.getTime() > settings.maxAgeMinutes * minute)
    return 'Outside registration window';

  const history: Pick<
    ModelEntries['pluginJob'],
    'series' | 'status' | 'autoRun'
  >[] = !ruleId
    ? []
    : await models.pluginJob.aggregate([
        {
          $match: {
            // Make the partial index predicate explicit for the MongoDB planner.
            autoRun: { $exists: true },
            'autoRun.ruleId': ruleId,
            pluginId,
            'autoRun.primarySeriesUid': seriesUid
          }
        },
        { $sort: { 'autoRun.attempt': 1 } },
        { $project: { status: 1, autoRun: 1, series: 1 } }
      ]);
  if (history.some(j => j.status !== 'failed')) return 'Already registered';
  if (history.length > maxRetries) return 'Retry limit reached';
  if (history.some(j => !j.autoRun?.retryable)) return 'Stop not confirmed';

  const register = settingsUpdatedAt !== undefined;
  if (register) {
    // A scan can outlive an edit to the global settings or an individual rule.
    const current = await models.serverParam.findById(settingsKey);
    if (current?.updatedAt.getTime() !== settingsUpdatedAt.getTime())
      return 'Settings changed';
    if (!ruleId) throw new Error('Missing rule ID');
    const latest = await models.autoRunRule.findById(ruleId);
    if (!latest || latest.updatedAt.getTime() !== rule.updatedAt?.getTime())
      return 'Rule changed';
    const fresh = await models.series.findById(seriesUid);
    if (!fresh || fresh.updatedAt.getTime() !== primary.updatedAt.getTime())
      return 'Series changed';
  }
  const plugin = await models.plugin.findById(pluginId);
  if (!plugin) return 'Plug-in unavailable';
  const countError = seriesCountError(plugin.inputs, rule.filters.length);
  if (countError) return countError;
  const matches = inputMatchers(rule, plugin);
  if (!matches[0](primary))
    return 'Target series does not meet plug-in requirements';
  const selected = await selectInputs(models, primary, matches, settledBy);
  if (typeof selected === 'string') return selected;
  if (!deps.jobManager.canRegister(pluginId))
    return 'No runner provides this plug-in';

  const series = await prepareJobInputs(
    models,
    plugin,
    selected.map(s => ({
      seriesUid: s.seriesUid,
      partialVolumeDescriptor: 'auto'
    })),
    { domains: [domain] },
    deps.seriesOrientationResolver,
    register
  );
  if (history.length && !isDeepStrictEqual(history[0].series, series))
    return 'Inputs changed since first attempt';
  if (register && ruleId) {
    await enqueueJob(models, deps.jobManager, {
      series,
      pluginId,
      priority,
      userEmail: autoRunUser,
      autoRun: {
        ruleId,
        ruleName: rule.name,
        primarySeriesUid: seriesUid,
        attempt: history.length + 1
      }
    });
  }
  return 'Eligible';
};

type ScanMode =
  | {
      updatedAt: Date;
      rules: (ModelEntries['autoRunRule'] & { updatedAt: Date })[];
      signal?: AbortSignal;
    }
  | { previewDomains: string[]; rule: AutoRuleCreate & { ruleId?: string } };

export const scan = async (
  deps: AutoRunDeps,
  settings: AutoRunSettings,
  mode: ScanMode,
  clock = () => new Date()
): Promise<AutoRunPreview> => {
  const result: AutoRunPreview = {
    matched: 0,
    eligible: 0,
    reasons: {},
    samples: []
  };
  const preview = 'previewDomains' in mode;
  const now = clock();
  if (!preview && (!settings.enabled || !withinTime(settings.time, now)))
    return result;
  const candidates: ScanRule[] = preview ? [mode.rule] : mode.rules;
  const rules = candidates
    .filter(r => preview || (r.enabled && withinTime(r.time, now)))
    .map(rule => ({ rule, matches: compileInputFilter(rule.filters[0]) }));
  if (!rules.length) return result;
  const from = new Date(now.getTime() - settings.maxAgeMinutes * minute);
  const until = preview
    ? now
    : new Date(now.getTime() - settings.waitMinutes * minute);
  // Skip bulk imports of historical images before opening any transactions.
  // Preview includes these rows so the administrator can see why they are skipped.
  const hours = settings.maxAcquisitionAgeHours;
  const acquisition =
    preview || hours === null
      ? {}
      : {
          seriesDate: {
            $gte: new Date(now.getTime() - hours * 60 * minute),
            $lte: now
          }
        };
  const cursor = deps.database.db
    .collection<Candidate>('series')
    .find(
      { updatedAt: { $gte: from, $lte: until }, ...acquisition },
      { projection: seriesProjection, sort: { updatedAt: -1 } }
    );
  for await (const primary of cursor) {
    for (const { rule, matches } of rules) {
      if (!preview && mode.signal?.aborted) return result;
      try {
        if (!matches(primary, 'auto')) continue;
      } catch (err) {
        deps.logger.warn(
          { err, ruleId: rule.ruleId },
          'Could not evaluate target series'
        );
        continue;
      }
      let reason: string;
      try {
        reason = preview
          ? await evaluate(deps, deps.models, settings, rule, primary, now)
          : await deps.transactionManager.withTransaction(models =>
              evaluate(
                deps,
                models,
                settings,
                rule,
                primary,
                clock(),
                mode.updatedAt
              )
            );
      } catch (err) {
        deps.logger.warn(
          { err, ruleId: rule.ruleId },
          'Could not prepare automatic job'
        );
        reason = 'Could not prepare inputs';
      }
      if (reason === 'Settings changed') return result;
      result.matched++;
      if (reason === 'Eligible') result.eligible++;
      result.reasons[reason] = (result.reasons[reason] ?? 0) + 1;
      if (
        preview &&
        result.samples.length < 20 &&
        mode.previewDomains.includes(primary.domain)
      ) {
        result.samples.push({
          seriesUid: primary.seriesUid,
          seriesDescription: primary.seriesDescription,
          reason
        });
      }
    }
  }
  return result;
};
