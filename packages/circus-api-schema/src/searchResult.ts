import { z } from 'zod';

export const searchResultOf = <Schema extends z.ZodType>(item: Schema) =>
  z.looseObject({
    items: z.array(item).describe('Results on the requested page.'),
    totalItems: z
      .number()
      .describe('Number of matching items across all pages.'),
    page: z.number().describe('One-based page number.')
  });

export type SearchResponse<Item> = z.input<
  ReturnType<typeof searchResultOf<z.ZodType<unknown, Item>>>
>;
