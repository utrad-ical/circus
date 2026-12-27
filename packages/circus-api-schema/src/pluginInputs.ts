import { z } from 'zod';
import * as mr from 'multi-integer-range';
import type { seriesDoc } from './series.ts';
import type { partialVolumeDescriptor } from './partialVolumeDescriptor.ts';
import type { SearchNode, SearchPattern } from './searchQuery/ast.ts';
import {
  compileSearchQuery,
  type SearchFields
} from './searchQuery/compile.ts';
import { parseSearchQuery } from './searchQuery/parse.ts';

export const pluginInputs = z
  .strictObject({
    minSeries: z
      .int()
      .positive()
      .optional()
      .describe('Minimum number of input series. Defaults to one.'),
    maxSeries: z
      .int()
      .positive()
      .optional()
      .describe('Maximum number of input series, if specified.'),
    filters: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe(
        'One filter applied to every input, or a list of filters in input order.'
      )
  })
  .refine(
    v => v.maxSeries === undefined || (v.minSeries ?? 1) <= v.maxSeries,
    'Invalid series count range'
  );

export type PluginInputs = z.infer<typeof pluginInputs>;

export const inputFields = {
  modality: { path: 'modality', type: 'text' },
  seriesDescription: { path: 'seriesDescription', type: 'text' },
  bodyPart: { path: 'bodyPart', type: 'text' },
  manufacturer: { path: 'manufacturer', type: 'text' },
  modelName: { path: 'modelName', type: 'text' },
  stationName: { path: 'stationName', type: 'text' },
  domain: { path: 'domain', type: 'text' },
  width: { path: 'width', type: 'number' },
  height: { path: 'height', type: 'number' },
  imageCount: { path: 'imageCount', type: 'number' },
  inputImageCount: { path: 'inputImageCount', type: 'number' }
} satisfies SearchFields;

type InputSeries = Pick<
  z.infer<typeof seriesDoc>,
  'images' | Exclude<keyof typeof inputFields, 'imageCount' | 'inputImageCount'>
>;
type Selection = z.infer<typeof partialVolumeDescriptor> | 'auto';

const parseFilter = (text: string) => {
  const node = parseSearchQuery(text);
  compileSearchQuery(node, inputFields);
  return node;
};

// Validate filters at registration and on edits. One bad filter in an image
// must not make the runner's entire catalog unavailable.
export const validatedPluginInputs = pluginInputs.superRefine(
  ({ filters }, ctx) => {
    if (!filters) return;
    const list = typeof filters === 'string' ? [filters] : filters;
    list.forEach((text, i) => {
      try {
        parseFilter(text);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          path: typeof filters === 'string' ? ['filters'] : ['filters', i],
          message:
            error instanceof Error ? error.message : 'Invalid input filter.'
        });
      }
    });
  }
);

export function inputFilterAt(inputs: PluginInputs | undefined, index: number) {
  const filters = inputs?.filters;
  return typeof filters === 'string' ? filters : (filters?.[index] ?? '');
}

export function seriesCountError(
  inputs: PluginInputs | undefined,
  count: number
) {
  const { minSeries = 1, maxSeries } = inputs ?? {};
  if (count < minSeries) return 'Select at least ' + minSeries + ' series.';
  if (maxSeries !== undefined && count > maxSeries)
    return 'Select at most ' + maxSeries + ' series.';
}

export function imageCounts(images: string, selection: Selection) {
  const ranges = mr.initialize(images);
  // Auto uses the first contiguous range. Resolving its orientation can
  // reverse the order, but does not change the number of images.
  const first = ranges[0];
  const inputImageCount =
    selection === 'auto'
      ? first
        ? first[1] - first[0] + 1
        : 0
      : (selection.end - selection.start) / selection.delta + 1;
  return { imageCount: mr.length(ranges), inputImageCount };
}

// Search patterns are literal parts separated by '*'. Match them in order
// without regular expression backtracking on series descriptions.
function matchesText(value: string, parts: SearchPattern) {
  if (parts.length === 1) return value === parts[0];
  if (!value.startsWith(parts[0])) return false;
  let pos = parts[0].length;
  for (let i = 1; i < parts.length - 1; i++) {
    const start = value.indexOf(parts[i], pos);
    if (start < 0) return false;
    pos = start + parts[i].length;
  }
  const end = parts[parts.length - 1];
  return pos + end.length <= value.length && value.endsWith(end);
}

type InputValues = InputSeries & ReturnType<typeof imageCounts>;
function matches(node: SearchNode, values: InputValues): boolean {
  switch (node.type) {
    case 'and':
      return node.operands.every(item => matches(item, values));
    case 'or':
      return node.operands.some(item => matches(item, values));
    case 'not':
      return !matches(node.operand, values);
    case 'term': {
      const value = values[node.key as keyof typeof inputFields];
      if (node.op === 'match')
        return node.values.some(parts =>
          typeof value === 'number'
            ? value === Number(parts[0])
            : matchesText(value, parts)
        );
      if (typeof value !== 'number') return false;
      switch (node.op) {
        case 'range':
          return value >= Number(node.min) && value <= Number(node.max);
        case '>':
          return value > Number(node.value);
        case '>=':
          return value >= Number(node.value);
        case '<':
          return value < Number(node.value);
        case '<=':
          return value <= Number(node.value);
      }
    }
  }
}

export const compileInputFilter = (text: string) => {
  const node = parseFilter(text);
  return (series: InputSeries, selection: Selection) =>
    !node ||
    matches(node, { ...series, ...imageCounts(series.images, selection) });
};

export const matchesInput = (
  text: string,
  series: InputSeries,
  selection: Selection
) => compileInputFilter(text)(series, selection);
