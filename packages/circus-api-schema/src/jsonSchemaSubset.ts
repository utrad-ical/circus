import { z } from 'zod';

const isRegExp = (pattern: string) => {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
};

const count = () => z.int().nonnegative().optional();

/**
 * The schema of one attribute, which the web UI (`JsonSchemaEditor`) edits.
 * With `enum`, the value is one of the options (`type` may be omitted).
 */
export const attributeSchema = z.strictObject({
  type: z
    .enum(['number', 'integer', 'string', 'boolean'])
    .optional()
    .describe('JSON type of the value.'),
  enum: z
    .array(z.union([z.string(), z.number()]))
    .optional()
    .describe('Allowed values for a selection field.'),
  // For strings
  pattern: z
    .string()
    .refine(isRegExp, 'Invalid regular expression')
    .optional()
    .describe('Regular expression the string must match.'),
  minLength: count().describe('Minimum string length.'),
  maxLength: count().describe('Maximum string length.'),
  // For numbers
  minimum: z.number().optional().describe('Inclusive lower bound.'),
  maximum: z.number().optional().describe('Inclusive upper bound.'),
  exclusiveMinimum: z.number().optional().describe('Exclusive lower bound.'),
  exclusiveMaximum: z.number().optional().describe('Exclusive upper bound.')
});

/**
 * The subset of JSON Schema that defines the attributes of cases and labels
 * of a project (`caseAttributesSchema` and `labelAttributesSchema`).
 */
export const jsonSchemaSubset = z.strictObject({
  type: z.literal('object').optional().describe('JSON type of the value.'),
  properties: z
    .record(z.string(), attributeSchema)
    .optional()
    .describe('Attribute definitions indexed by key.'),
  required: z
    .array(z.string())
    .optional()
    .describe('Keys that must have a value.')
});
