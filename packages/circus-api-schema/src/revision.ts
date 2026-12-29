import { z } from 'zod';
import { dateField } from './formats.ts';
import {
  revisionSeriesEntry,
  revisionSeriesEntryCreate
} from './revisionSeriesEntry.ts';

export const revisionStatus = z.enum([
  'draft',
  'review',
  'returned',
  'revised',
  'verified',
  'rejected',
  'approved'
]);
export type RevisionStatus = z.infer<typeof revisionStatus>;

/** A revision of a case */
export const revision = z.strictObject({
  creator: z
    .string()
    .describe('The e-mail address of the creator of this revision.'),
  date: dateField().describe('When the revision was created.'),
  description: z
    .string()
    .describe('Message describing the changes in this revision.'),
  attributes: z
    .record(z.string(), z.unknown())
    .describe('Case attributes defined by the project.'),
  // Older clients could record arbitrary strings.
  status: z
    .string()
    .nullable()
    .describe('Status at the time of saving, or null when disabled.'),
  series: z
    .array(revisionSeriesEntry)
    .min(1)
    .describe('Ordered series and their labels in this revision.')
});

/** Creates a revision. The server sets the creator and the date. */
export const revisionCreate = revision
  .omit({ creator: true, date: true })
  .extend({
    description: revision.shape.description.default(''),
    status: revisionStatus
      .nullish()
      .describe(
        'Omit to use draft when enabled or null when disabled. An explicit status must be enabled in the project.'
      ),
    series: z
      .array(revisionSeriesEntryCreate)
      .min(1)
      .describe('Ordered series and their labels in this revision.')
  });
