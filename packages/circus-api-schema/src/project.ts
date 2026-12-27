import { z } from 'zod';
import { color, dateField, kebab, num } from './formats.ts';
import { jsonSchemaSubset } from './jsonSchemaSubset.ts';

/** A project in the database */
export const projectDoc = z
  .strictObject({
    projectId: z
      .string()
      .max(64)
      .describe('Randomly-generated project ID. It must be globally unique.'),
    projectName: z.string().max(64).describe('Short name for this project.'),
    icon: z
      .looseObject({
        glyph: kebab().describe('Icon glyph name.'),
        color: color().describe('Foreground color of the icon.'),
        backgroundColor: color().describe('Background color of the icon.')
      })
      .describe('Project icon.'),
    description: z.string().max(1024).describe('Description of the project.'),
    tags: z
      .array(
        z.looseObject({
          caption: z.string().optional().describe('Display text of the tag.'),
          color: color().optional().describe('Display color of the tag.')
        })
      )
      .describe(
        'Available case tags. Use the name of a tag when assigning it to a case.'
      ),
    caseAttributesSchema: jsonSchemaSubset.describe(
      'The schema of case attributes (a subset of JSON Schema).'
    ),
    labelAttributesSchema: jsonSchemaSubset.describe(
      'The schema of label attributes (a subset of JSON Schema).'
    ),
    windowPresets: z
      .array(
        z.looseObject({
          label: z.string().describe('Preset name.'),
          level: num().describe('Window center.'),
          width: num().describe('Window width.')
        })
      )
      .describe('Named window settings for the image viewer.'),
    windowPriority: z
      .enum([
        'dicom,preset,auto',
        'dicom,auto',
        'preset,dicom,auto',
        'preset,auto',
        'auto'
      ])
      .describe(
        'Order in which the viewer tries DICOM, preset and estimated window settings.'
      ),
    createdAt: dateField().describe('When this record was created.'),
    updatedAt: dateField().describe('When this record was last updated.')
  })
  .describe('Represents a project.');

export const projectCreate = projectDoc.omit({
  projectId: true,
  createdAt: true,
  updatedAt: true
});

export const projectPatch = projectCreate.partial();
