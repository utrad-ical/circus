import { z } from 'zod';
import { dateField, dockerId } from './formats.ts';
import { compileInputFilter } from './pluginInputs.ts';

export const autoRunnerUser = '#auto-runner';

const executableTime = z
  .strictObject({
    enabled: z.boolean(),
    weekdays: z.array(z.int().min(0).max(6)),
    start: z.iso.time({ precision: -1 }),
    end: z.iso.time({ precision: -1 })
  })
  .refine(
    t => !t.enabled || t.weekdays.length > 0,
    'Select at least one weekday.'
  );

export type ExecutableTime = z.infer<typeof executableTime>;
export const unrestrictedTime = (): ExecutableTime => ({
  enabled: false,
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  start: '00:00',
  end: '00:00'
});

const autoRule = z.strictObject({
  ruleId: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(128),
  enabled: z.boolean(),
  pluginId: dockerId(),
  priority: z.union([z.literal(-10), z.literal(0), z.literal(10)]),
  maxRetries: z.int().nonnegative(),
  time: executableTime,
  filters: z
    .array(
      z.string().superRefine((text, ctx) => {
        try {
          compileInputFilter(text);
        } catch (error) {
          ctx.addIssue({
            code: 'custom',
            message: error instanceof Error ? error.message : 'Invalid filter.'
          });
        }
      })
    )
    .min(1)
});
export type AutoRule = z.infer<typeof autoRule>;

export const autoRunnerSettings = z
  .strictObject({
    enabled: z.boolean(),
    intervalSeconds: z.int().positive().max(86400),
    waitMinutes: z.int().nonnegative(),
    maxAgeMinutes: z.int().positive(),
    maxAcquisitionAgeHours: z.int().positive().nullable(),
    time: executableTime,
    rules: z.array(autoRule)
  })
  .refine(
    s => s.waitMinutes < s.maxAgeMinutes,
    'The waiting period must be shorter than the registration window.'
  )
  .refine(
    s => new Set(s.rules.map(r => r.ruleId)).size === s.rules.length,
    'Duplicate rule ID.'
  );
export type AutoRunnerSettings = z.infer<typeof autoRunnerSettings>;

export const defaultAutoRunnerSettings = (): AutoRunnerSettings => ({
  enabled: false,
  intervalSeconds: 60,
  waitMinutes: 5,
  maxAgeMinutes: 120,
  maxAcquisitionAgeHours: 24,
  time: unrestrictedTime(),
  rules: []
});

export const autoRunnerUpdate = z.strictObject({
  version: z.int().nonnegative(),
  settings: autoRunnerSettings
});

export const autoRunnerDoc = autoRunnerUpdate.extend({
  key: z.literal('settings'),
  createdAt: dateField(),
  updatedAt: dateField()
});

export const autoRunnerView = autoRunnerUpdate.extend({ timeZone: z.string() });
export type AutoRunnerView = z.infer<typeof autoRunnerView>;

export const autoRunnerPreview = z.strictObject({
  matched: z.int(),
  eligible: z.int(),
  reasons: z.record(z.string(), z.int()),
  samples: z.array(
    z.strictObject({
      seriesUid: z.string(),
      seriesDescription: z.string(),
      reason: z.string()
    })
  )
});
export type AutoRunnerPreview = z.infer<typeof autoRunnerPreview>;
