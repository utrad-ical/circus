import { z } from 'zod';

/**
 * A value to match, split at the wildcards (`*`).
 * `['JOHN']` matches "JOHN" exactly, `['JOHN', '']` matches values
 * starting with "JOHN", and `['J', 'N']` matches "J*N".
 * The parts themselves are literal; they contain no escapes.
 */
export const searchPattern = z.array(z.string()).min(1);

/** A field name, as written before ":" */
const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/);

/** A condition on a single field */
export const searchTerm = z.union([
  // key:v, key:a,b
  z.strictObject({
    type: z.literal('term'),
    key,
    op: z.literal('match'),
    values: z.array(searchPattern).min(1)
  }),
  // key:>v, key:>=v, key:<v, key:<=v (also key:v.. and key:..v)
  z.strictObject({
    type: z.literal('term'),
    key,
    op: z.enum(['>', '>=', '<', '<=']),
    value: z.string()
  }),
  // key:a..b, inclusive
  z.strictObject({
    type: z.literal('term'),
    key,
    op: z.literal('range'),
    min: z.string(),
    max: z.string()
  })
]);

export type SearchPattern = z.infer<typeof searchPattern>;
export type SearchTerm = z.infer<typeof searchTerm>;

export type SearchNode =
  | SearchTerm
  | { type: 'not'; operand: SearchNode }
  | { type: 'and' | 'or'; operands: SearchNode[] };

/**
 * The tree of a search condition. Values are kept as strings;
 * they are interpreted by the type of each field.
 * `and` and `or` have two or more operands, none of the same type.
 */
export const searchNode: z.ZodType<SearchNode> = z.lazy(() =>
  z.union([
    searchTerm,
    z.strictObject({ type: z.literal('not'), operand: searchNode }),
    z
      .strictObject({
        type: z.enum(['and', 'or']),
        operands: z.array(searchNode).min(2)
      })
      .refine(
        node => node.operands.every(o => o.type !== node.type),
        'Nested operands of the same type must be flattened'
      )
  ])
);
