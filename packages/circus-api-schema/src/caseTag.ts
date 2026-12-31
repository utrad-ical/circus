import { z } from 'zod';
import { color } from './formats.ts';

const tagName = (schema: z.ZodString) =>
  schema
    .min(1, 'Enter a tag name.')
    .max(32, 'Tag names must be at most 32 characters long.');

// Normalize names on input only. Reading a case must preserve its stored tags.
export const storedTagName = tagName(z.string());
const inputTagName = tagName(z.string().trim());

export const caseTags = z
  .array(inputTagName)
  .refine(names => new Set(names).size === names.length, 'Duplicate tag name.')
  .describe(
    'Case tag names. An empty array clears all tags when replacing them.'
  );

const projectTag = z.strictObject({
  name: storedTagName,
  color: color().optional().describe('Display color of the tag.')
});

export const storedProjectTags = z
  .array(projectTag)
  .describe(
    'Available case tags. Use the name of a tag when assigning it to a case.'
  );

export const projectTags = z
  .array(projectTag.extend({ name: inputTagName }))
  .refine(
    tags => new Set(tags.map(t => t.name)).size === tags.length,
    'Duplicate tag name.'
  );
