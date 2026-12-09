import type { SearchNode, SearchPattern, SearchTerm } from './ast.ts';

/**
 * How a field is searched.
 * - `text`: exact match, or a pattern with `*`
 * - `choice`: one of `options`, exact match only
 * - `number`: exact match, comparison, range
 * - `date`: by day; exact match (the whole day), comparison, range
 * - `textArray`: matches one of the elements, as `text`
 */
export type SearchField =
  | { path: string; type: 'text' | 'number' | 'date' | 'textArray' }
  | { path: string; type: 'choice'; options: readonly string[] };

/** The fields that can be searched, by the name written in conditions */
export type SearchFields = Record<string, SearchField>;

/** A search condition that cannot be turned into a database query */
export class SearchConditionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchConditionError';
  }
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toNumber = (key: string, value: string) => {
  const n = Number(value);
  if (value.trim() === '' || !Number.isFinite(n))
    throw new SearchConditionError(`"${value}" is not a number (${key})`);
  return n;
};

const relativeUnits: Record<string, (d: Date, n: number) => void> = {
  d: (d, n) => d.setDate(d.getDate() + n),
  w: (d, n) => d.setDate(d.getDate() + n * 7),
  mo: (d, n) => d.setMonth(d.getMonth() + n),
  y: (d, n) => d.setFullYear(d.getFullYear() + n)
};

/**
 * Returns the start of the given day (in the local time).
 * Takes `YYYY-MM-DD`, `today`, or a day relative to today
 * such as `-7d`, `-2w`, `-3mo` and `-1y`.
 */
export const startOfDay = (key: string, value: string, now = new Date()) => {
  const invalid = () =>
    new SearchConditionError(
      `"${value}" is not a date like 2026-01-31, today or -7d (${key})`
    );
  const absolute = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (absolute) {
    const [y, m, d] = absolute.slice(1).map(Number);
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1) throw invalid();
    return date;
  }
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (value === 'today') return date;
  const relative = /^([+-]\d+)(d|w|mo|y)$/.exec(value);
  if (!relative) throw invalid();
  relativeUnits[relative[2]](date, Number(relative[1]));
  return date;
};

const nextDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

const isPattern = (pattern: SearchPattern) => pattern.length > 1;

const toRegExp = (pattern: SearchPattern) => ({
  $regex: '^' + pattern.map(escapeRegExp).join('.*') + '$'
});

/** A date in EJSON */
const toDate = (date: Date) => ({ $date: date.toISOString() });

const compileTerm = (
  term: SearchTerm,
  fields: SearchFields,
  now: Date
): object => {
  const field = Object.hasOwn(fields, term.key) ? fields[term.key] : undefined;
  if (!field) {
    throw new SearchConditionError(
      `"${term.key}" cannot be searched. Use one of: ${Object.keys(fields).join(', ')}`
    );
  }
  const { path } = field;
  const cannot = (what: string) =>
    new SearchConditionError(`${what} cannot be used for ${term.key}`);

  switch (field.type) {
    case 'text':
    case 'textArray':
    case 'choice': {
      if (term.op !== 'match') throw cannot('Comparison or range');
      if (field.type === 'choice') {
        for (const pattern of term.values) {
          if (isPattern(pattern)) throw cannot('A wildcard (*)');
          if (!field.options.includes(pattern[0]))
            throw new SearchConditionError(
              `"${pattern[0]}" is not one of ${field.options.join(', ')} (${term.key})`
            );
        }
      }
      const values = term.values.map(p => (isPattern(p) ? toRegExp(p) : p[0]));
      return { [path]: values.length === 1 ? values[0] : { $in: values } };
    }
    case 'number': {
      if (term.op === 'match') {
        const values = term.values.map(p => {
          if (isPattern(p)) throw cannot('A wildcard (*)');
          return toNumber(term.key, p[0]);
        });
        return { [path]: values.length === 1 ? values[0] : { $in: values } };
      }
      if (term.op === 'range') {
        return {
          [path]: {
            $gte: toNumber(term.key, term.min),
            $lte: toNumber(term.key, term.max)
          }
        };
      }
      const op = { '>': '$gt', '>=': '$gte', '<': '$lt', '<=': '$lte' }[
        term.op
      ];
      return { [path]: { [op]: toNumber(term.key, term.value) } };
    }
    case 'date': {
      const day = (value: string) => startOfDay(term.key, value, now);
      switch (term.op) {
        case 'match': {
          const ranges = term.values.map(p => {
            if (isPattern(p)) throw cannot('A wildcard (*)');
            const start = day(p[0]);
            return {
              [path]: { $gte: toDate(start), $lt: toDate(nextDay(start)) }
            };
          });
          return ranges.length === 1 ? ranges[0] : { $or: ranges };
        }
        case 'range':
          return {
            [path]: {
              $gte: toDate(day(term.min)),
              $lt: toDate(nextDay(day(term.max)))
            }
          };
        case '>':
          return { [path]: { $gte: toDate(nextDay(day(term.value))) } };
        case '>=':
          return { [path]: { $gte: toDate(day(term.value)) } };
        case '<':
          return { [path]: { $lt: toDate(day(term.value)) } };
        case '<=':
          return { [path]: { $lt: toDate(nextDay(day(term.value))) } };
      }
    }
  }
};

/**
 * Turns a search condition into a MongoDB query in EJSON (relaxed),
 * which the search API takes as `filter` after `JSON.stringify`.
 * Dates are by the local time of the caller, as in the web UI.
 * @param fields The fields that can be searched.
 * @param now The time `today` and relative dates are based on.
 * @throws {SearchConditionError} For unknown fields and invalid values.
 */
export const compileSearchQuery = (
  node: SearchNode | null,
  fields: SearchFields,
  now = new Date()
): object => {
  if (!node) return {};
  switch (node.type) {
    case 'term':
      return compileTerm(node, fields, now);
    case 'not':
      // Also matches documents without the field, like `$ne`
      return { $nor: [compileSearchQuery(node.operand, fields, now)] };
    case 'and':
    case 'or':
      return {
        ['$' + node.type]: node.operands.map(o =>
          compileSearchQuery(o, fields, now)
        )
      };
  }
};
