import { z } from 'zod';
import { dateField, dockerId } from './formats.ts';
import { compileInputFilter } from './pluginInputs.ts';

export const autoRunUser = '#auto-run';
export const autoRunRetryLimit = 2;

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

export const autoRuleDoc = z.strictObject({
  ruleId: z.string().regex(/^[0-7][0-9a-hjkmnp-tv-z]{25}$/),
  createdAt: dateField(),
  updatedAt: dateField(),
  name: z.string().trim().min(1).max(128),
  enabled: z.boolean(),
  pluginId: dockerId(),
  priority: z.union([z.literal(-10), z.literal(0), z.literal(10)]),
  maxRetries: z.int().nonnegative().max(autoRunRetryLimit),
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
export const autoRuleCreate = autoRuleDoc.omit({
  ruleId: true,
  createdAt: true,
  updatedAt: true
});
export const autoRulePatch = autoRuleCreate
  .partial()
  .extend({ updatedAt: dateField() });
export type AutoRule = z.input<typeof autoRuleDoc>;
export type AutoRuleCreate = z.infer<typeof autoRuleCreate>;

export const autoRunSettings = z
  .strictObject({
    enabled: z.boolean(),
    waitMinutes: z.int().nonnegative(),
    maxAgeMinutes: z.int().positive(),
    maxAcquisitionAgeHours: z.int().positive().nullable(),
    time: executableTime
  })
  .refine(s => s.waitMinutes < s.maxAgeMinutes, {
    path: ['maxAgeMinutes'],
    message: 'The deadline must be longer than the transfer wait.'
  });
export type AutoRunSettings = z.infer<typeof autoRunSettings>;

export const defaultAutoRunSettings = (): AutoRunSettings => ({
  enabled: false,
  waitMinutes: 5,
  maxAgeMinutes: 120,
  maxAcquisitionAgeHours: 24,
  time: unrestrictedTime()
});

export const autoRunUpdate = z.strictObject({
  updatedAt: dateField().nullable(),
  settings: autoRunSettings
});
export const autoRunView = autoRunUpdate.extend({ timeZone: z.string() });
export type AutoRunView = z.input<typeof autoRunView>;

export const autoRunPreviewRequest = z.strictObject({
  settings: autoRunSettings,
  rule: autoRuleCreate,
  ruleId: autoRuleDoc.shape.ruleId.optional()
});

export const autoRunPreview = z.strictObject({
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
export type AutoRunPreview = z.infer<typeof autoRunPreview>;
