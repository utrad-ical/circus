import { z } from 'zod';

export const icon = z
  .strictObject({
    glyph: z.string().describe('Icon glyph name.'),
    color: z.string().describe('Foreground color of the icon.'),
    backgroundColor: z.string().describe('Background color of the icon.')
  })
  .describe('Represents an icon for projects and apps.');
