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
  runnerId: z
    .string()
    .describe('Configured ID of the runner handling the job.'),
  requestId: requestId.describe('Identifier of this execution on the runner.'),
  phase: z
    .enum([
      'preparing',
      'submitting',
      'running',
      'cancelling',
      'collectingLogs',
      'retrieving',
      'validating'
    ])
    .describe('Current stage of job execution.'),
  lastContactAt: dateField().describe(
    'Last time the server confirmed the execution state.'
  ),
  unreachableSince: dateField()
    .optional()
    .describe('When the runner first became unreachable.'),
  cancelRequested: z
    .boolean()
    .optional()
    .describe('Whether cancellation has been requested.')
});
export type Execution = z.infer<typeof execution>;

export const pluginJobDoc = z
  .strictObject({
    jobId: z.string().describe('The unique ID of the job.'),
    pluginId: z
      .string()
      .describe('ID of the plug-in version selected for this job.'),
    userEmail: z
      .string()
      .describe(
        'Email address of the submitter, or "#auto-run" for an automatic job.'
      ),
    autoRun: z
      .strictObject({
        ruleId: z.string().describe('ID of the rule that registered this job.'),
        ruleName: z.string().describe('Rule name at registration.'),
        primarySeriesUid: z
          .string()
          .describe('Series Instance UID of the target series.'),
        attempt: z
          .int()
          .positive()
          .describe('Attempt number starting at 1 for the initial job.'),
        retryable: z
          .boolean()
          .optional()
          .describe(
            'The failed job is eligible for a retry if the rule permits one.'
          )
      })
      .optional()
      .describe('Registration details for jobs submitted by Auto Run.'),
    status: pluginJobStatus,
    // Older jobs have no queue priority or execution record.
    priority: z
      .int()
      .optional()
      .describe('Queue priority. Higher values run first.'),
    execution: execution
      .optional()
      .describe('Execution state recorded while a runner handles the job.'),
    errorMessage: z
      .string()
      .nullable()
      .describe("Contains an error message if the status is 'failed'."),
    series: z
      .array(
        seriesEntry.extend({
          requiredPrivateTags: z
            .string()
            .optional()
            .describe(
              'Reserved for compatibility. Currently ignored when preparing CAD input.'
            )
        })
      )
      .min(1)
      .describe(
        'Input series with their resolved image ranges, in execution order.'
      ),
    feedbacks: z
      .array(pluginJobFeedback)
      .describe('Personal and consensual feedback on the results.'),
    startedAt: dateField().nullable().describe('Job start time.'),
    finishedAt: dateField().nullable().describe('Job finish time.'),
    results: z
      .record(z.string(), z.unknown())
      .nullable()
      .describe(
        'The results written by the plug-in (`results.json`), ' +
          'whose shape is defined by the plug-in and its displays.'
      ),
    createdAt: dateField().describe('When the job was registered.'),
    updatedAt: dateField().describe('When the job was last updated.')
  })
  .describe('Represents a CIRCUS CS plug-in job.');

// Waiting reasons depend on current runner availability and are not persisted.
export const pluginJobView = pluginJobDoc.extend({
  waitingReason: z
    .enum(['missing', 'disabled', 'unavailable', 'full', 'uploadLimit'])
    .optional()
    .describe('Current reason a queued job cannot start, if known.')
});

/**
 * A plug-in job returned by the search endpoints, without the results,
 * and with the domain and the patient info of the first series.
 */
export const pluginJobSearchResult = pluginJobDoc
  .omit({ results: true })
  .extend({
    myListIds,
    domain: z.string().describe('Domain of the first input series.'),
    patientInfo: patientInfo.optional()
  });

const phases = {
  preparing: 'Preparing input',
  submitting: 'Sending input',
  running: 'Running CAD',
  cancelling: 'Stopping CAD',
  collectingLogs: 'Collecting logs',
  retrieving: 'Receiving results',
  validating: 'Validating results'
};
const reasons = {
  full: 'Waiting for a runner slot',
  unavailable: 'Runner unavailable',
  missing: 'No runner has this plug-in',
  disabled: 'Disabled on all matching runners',
  uploadLimit: 'Waiting for an upload slot'
};

type JobProgress = Pick<
  z.input<typeof pluginJobView>,
  'status' | 'execution' | 'waitingReason'
>;

export const jobQueueState = (job: JobProgress) => {
  if (job.status === 'in_queue') {
    const reason = job.waitingReason;
    return reason === 'missing' ||
      reason === 'disabled' ||
      reason === 'unavailable'
      ? 'blocked'
      : 'waiting';
  }
  const ex = job.execution;
  if (ex?.unreachableSince) return 'blocked';
  if (ex?.cancelRequested || ex?.phase === 'cancelling') return 'cancelling';
  return ex?.phase === 'running' ? 'running' : 'processing';
};

export const jobStage = (job: JobProgress) => {
  if (job.status === 'in_queue')
    return job.waitingReason ? reasons[job.waitingReason] : 'Queued';
  if (job.status !== 'processing')
    return {
      failed: 'Failed',
      cancelled: 'Cancelled',
      finished: 'Finished',
      invalidated: 'Invalidated'
    }[job.status];
  const ex = job.execution;
  if (!ex) return 'Processing';
  if (ex.unreachableSince)
    return ex.cancelRequested
      ? 'Cancellation unconfirmed · Reconnecting'
      : 'Reconnecting to runner';
  if (ex.cancelRequested) return 'Cancellation requested';
  return phases[ex.phase];
};
