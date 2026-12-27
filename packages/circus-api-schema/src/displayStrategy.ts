import { z } from 'zod';

/**
 * Determines how plug-in results are displayed and how feedback is collected.
 */
export const displayStrategy = z
  .array(
    z.looseObject({
      type: z
        .string()
        .optional()
        .describe('Display component used to present this section.'),
      feedbackKey: z
        .string()
        .optional()
        .describe('Key for this section in the feedback data.'),
      caption: z.string().optional().describe('Heading of the section.'),
      options: z
        .record(z.string(), z.unknown())
        .optional()
        .describe('Settings specific to the display component.')
    })
  )
  .describe(
    'Ordered sections of the result display and their feedback settings.'
  );
