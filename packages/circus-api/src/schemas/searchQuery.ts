import { z } from 'zod';

// Document the query string handled by performSearch, without parsing it here.
const sort = (defaultOrder: string) =>
  z
    .string()
    .optional()
    .describe(
      `JSON object mapping up to five fields to 1 (ascending) or -1 (descending). Defaults to ${defaultOrder}.`
    );

export const searchQuery = z.strictObject({
  filter: z
    .string()
    .optional()
    .describe(
      'MongoDB filter encoded as Extended JSON. Available fields depend on the search target.'
    ),
  sort: sort('most recently created first'),
  page: z.int().positive().default(1).describe('One-based page number.'),
  limit: z
    .int()
    .positive()
    .max(200)
    .default(20)
    .describe('Number of items per page.')
});

export const listSearchQuery = searchQuery.extend({
  sort: sort('most recently added to the list first')
});
