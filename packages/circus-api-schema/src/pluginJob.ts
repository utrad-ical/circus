import { myListIds } from './myList.ts';
import { z } from 'zod';
import { requestId } from './jobRunner.ts';
import { dateField } from './formats.ts';
import { patientInfo } from './patientInfo.ts';
import { pluginJobFeedback } from './pluginJobFeedback.ts';
import { seriesEntry } from './seriesEntry.ts';

export const pluginJobStatus = z
  .enum([
    'in_queue',
    'processing',
    'finished',
    'cancelled',
    'failed',
    'invalidated'
  ])
  .describe('The current status of this job.');

export const execution = z.strictObject({
  runnerId: z.string(),
  requestId,
  phase: z.enum([
    'preparing',
    'submitting',
    'running',
    'cancelling',
    'collectingLogs',
    'retrieving',
    'validating'
  ]),
  lastContactAt: dateField(),
  unreachableSince: dateField().optional(),
  cancelRequested: z.boolean().optional()
});
export type Execution = z.infer<typeof execution>;

export const pluginJobDoc = z
  .strictObject({
    jobId: z.string().describe('The unique ID of the job.'),
    pluginId: z.string(),
    userEmail: z.string(),
    autoRun: z
      .strictObject({
        ruleId: z.string(),
        ruleName: z.string(),
        primarySeriesUid: z.string(),
        attempt: z.int().positive(),
        retryable: z.boolean().optional()
      })
      .optional(),
    status: pluginJobStatus,
    // Older jobs have no queue priority or execution record.
    priority: z.int().optional(),
    execution: execution.optional(),
    errorMessage: z
      .string()
      .nullable()
      .describe("Contains an error message if the status is 'failed'."),
    series: z
      .array(seriesEntry.extend({ requiredPrivateTags: z.string().optional() }))
      .min(1),
    feedbacks: z.array(pluginJobFeedback),
    startedAt: dateField().nullable().describe('Job start time.'),
    finishedAt: dateField().nullable().describe('Job finish time.'),
    results: z
      .record(z.string(), z.unknown())
      .nullable()
      .describe(
        'The results written by the plug-in (`results.json`), ' +
          'whose shape is defined by the plug-in and its displays.'
      ),
    createdAt: dateField(),
    updatedAt: dateField()
  })
  .describe('Represents a CIRCUS CS plug-in job.');

// Waiting reasons depend on current runner availability and are not persisted.
export const pluginJobView = pluginJobDoc.extend({
  waitingReason: z
    .enum(['missing', 'disabled', 'unavailable', 'full', 'uploadLimit'])
    .optional()
});

/**
 * A plug-in job returned by the search endpoints, without the results,
 * and with the domain and the patient info of the first series.
 */
export const pluginJobSearchResult = pluginJobDoc
  .omit({ results: true })
  .extend({
    myListIds,
    domain: z.string(),
    patientInfo: patientInfo.optional()
  });
