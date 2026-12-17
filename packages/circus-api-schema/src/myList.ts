import { z } from 'zod';
import { dateField } from './formats.ts';
import { myListEditor } from './myListEditor.ts';

// In order of increasing display priority.
export const myListIndicator = z.enum([
  'star',
  'question',
  'exclamation',
  'doubleExclamation',
  'cross'
]);

export const myListIds = z
  .array(z.string())
  .describe('Lists owned by the current user that contain this item.');

export const myListResourceType = z.enum([
  'series',
  'clinicalCases',
  'pluginJobs'
]);

/** A my list in the database, with its items */
export const myListDoc = z
  .strictObject({
    myListId: z.string(),
    indicator: myListIndicator.optional(),
    ownerEmail: z.string().describe('The user who made this list.'),
    name: z.string().min(1).max(64),
    resourceType: myListResourceType,
    public: z.boolean().describe('Whether anyone can read the items.'),
    editors: z
      .array(myListEditor)
      .describe('The users and groups who can edit the items.'),
    items: z
      .array(
        z.strictObject({
          resourceId: z.string().describe('One of jobId, seriesUid, caseId'),
          createdAt: dateField()
        })
      )
      .max(1000),
    createdAt: dateField(),
    updatedAt: dateField()
  })
  .describe('Represents a my list.');
