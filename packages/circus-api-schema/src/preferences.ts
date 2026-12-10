import { z } from 'zod';
import { num } from './formats.ts';

/** A saved search: the condition as a search query, and how it is shown */
const searchPreset = z.strictObject({
  name: z.string(),
  query: z.string(),
  /** The sort order such as `-createdAt`; the default of the page if absent */
  sort: z
    .string()
    .regex(/^-?[\w.]+$/)
    .optional(),
  /** The number of items per page; the default if absent */
  limit: z.number().int().positive().optional()
});

export const preferences = z
  .strictObject({
    theme: z.enum(['mode_black', 'mode_white']).optional(),
    personalInfoView: z.boolean().optional(),
    seriesSearchPresets: z.array(searchPreset).optional(),
    caseSearchPresets: z.array(searchPreset).optional(),
    pluginJobSearchPresets: z.array(searchPreset).optional(),
    referenceLine: z.boolean().optional(),
    initailAlphaForNewLabels: num({ min: 0, max: 1 }).optional(),
    windowPropagationScope: z.enum(['all', 'series', 'viewer']).optional(),
    interpolationMode: z.enum(['nearestNeighbor', 'trilinear']).optional(),
    scrollBars: z.enum(['none', 'small', 'large']).optional(), // Deprecated
    scrollBarsInfo: z
      .looseObject({
        size: z.enum(['small', 'large']).optional(),
        position: z.enum(['right', 'left', 'top', 'bottom']).optional(),
        visibility: z.enum(['none', 'always', 'hover']).optional()
      })
      .optional(),
    maintainAspectRatio: z.boolean().optional(),
    fixCenterOfGravity: z.boolean().optional(),
    dimmedOutlineFor2DLabels: z.enum(['hide', 'show', 'infinity']).optional(),
    revisionMessageTemplates: z.array(z.string()).optional(),
    labelColors: z
      .looseObject({
        useDefault: z.boolean().optional(),
        customColors: z.array(z.string().regex(/^#[0-9a-f]{6}$/)).optional()
      })
      .optional()
  })
  .describe("The object that holds the user's preference.");
