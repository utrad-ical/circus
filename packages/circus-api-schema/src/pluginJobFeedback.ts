import { z } from 'zod';
import { dateField } from './formats.ts';

const actionLog = z
  .array(
    z.strictObject({
      date: dateField().describe('When the action occurred.'),
      action: z.string().describe('Action recorded by the result display.'),
      data: z
        .record(z.string(), z.unknown())
        .optional()
        .describe('Additional data recorded for this action.')
    })
  )
  .describe('The operations of the user while making this feedback.');

/** A feedback entry in a plug-in job in the database */
export const pluginJobFeedback = z
  .strictObject({
    feedbackId: z.string().describe('ID of this assessment.'),
    isConsensual: z
      .boolean()
      .describe(
        'True for a consensus assessment, false for an individual assessment.'
      ),
    userEmail: z
      .string()
      .describe('Email address of the reader who submitted the assessment.'),
    data: z
      .unknown()
      .describe('The feedback, whose shape is defined by the displays.'),
    actionLog: actionLog.optional(),
    createdAt: dateField().describe('When the feedback was submitted.')
  })
  .describe('Represents a CIRCUS CS feedback entry.');

/** Registers a feedback */
export const pluginJobFeedbackCreate = z.strictObject({
  data: z
    .unknown()
    .describe('Feedback values defined by the plug-in displays.'),
  actionLog: actionLog.optional()
});
