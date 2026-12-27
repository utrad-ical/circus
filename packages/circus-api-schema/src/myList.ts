import { z } from 'zod';
import { dateField } from './formats.ts';
import { myListEditor } from './myListEditor.ts';

// In order of increasing display priority.
export const myListIndicator = z
  .enum(['star', 'question', 'exclamation', 'doubleExclamation', 'cross'])
  .describe(
    'Marker shown on items in this list. The last matching marker in the enumeration takes precedence.'
  );

export const myListIds = z
  .array(z.string())
  .describe('Lists owned by the current user that contain this item.');

export const myListResourceType = z
  .enum(['series', 'clinicalCases', 'pluginJobs'])
  .describe('Type of item the list contains.');

/** A my list in the database, with its items */
export const myListDoc = z
  .strictObject({
    myListId: z.string().describe('Unique ID of the list.'),
    indicator: myListIndicator.optional(),
    ownerEmail: z.string().describe('The user who made this list.'),
    name: z.string().min(1).max(64).describe('Name shown in My List.'),
    resourceType: myListResourceType,
    public: z
      .boolean()
      .describe(
        'Whether any signed-in user can read the item IDs. Access to the items is checked separately.'
      ),
    editors: z
      .array(myListEditor)
      .describe('The users and groups who can edit the items.'),
    items: z
      .array(
        z.strictObject({
          resourceId: z.string().describe('One of jobId, seriesUid, caseId'),
          createdAt: dateField().describe('When this record was created.')
        })
      )
      .max(1000),
    createdAt: dateField().describe('When this record was created.'),
    updatedAt: dateField().describe('When this record was last updated.')
  })
  .describe('Represents a my list.');
