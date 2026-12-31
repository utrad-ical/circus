import { z } from 'zod';

export const deleteQuery = z.strictObject({
  force: z
    .literal('1')
    .optional()
    .describe('Also remove the item from every list that contains it.')
});
