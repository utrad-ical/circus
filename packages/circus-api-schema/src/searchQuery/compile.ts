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
  if (!/^-?\d+(\.\d+)?$/.test(value))
    throw new SearchConditionError(`"${value}" is not a number (${key})`);
  return Number(value);
};

/** A calendar day; `month` is 0-based, and the values may overflow */
interface Day {
  year: number;
  month: number;
  date: number;
}

const daysInMonth = (year: number, month: number) => {
  const d = new Date(0);
  d.setUTCFullYear(year, month + 1, 0); // The last day of the month
  return d.getUTCDate();
};

/** The start of the day in the local time (01:00 if 00:00 is skipped) */
const toLocal = ({ year, month, date }: Day) => {
  const d = new Date(0);
  d.setFullYear(year, month, date);
  d.setHours(0, 0, 0, 0);
  return d;
};

/** Moves months and years, keeping the day within the month (Mar 31 -> Feb 28) */
const addMonths = (day: Day, months: number): Day => {
  const total = day.year * 12 + day.month + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  return { year, month, date: Math.min(day.date, daysInMonth(year, month)) };
};

const relativeUnits: Record<string, (day: Day, n: number) => Day> = {
  d: (day, n) => ({ ...day, date: day.date + n }),
  w: (day, n) => ({ ...day, date: day.date + n * 7 }),
  mo: (day, n) => addMonths(day, n),
  y: (day, n) => addMonths(day, n * 12)
};

/**
 * Reads the day of `YYYY-MM-DD`, `today`, or a day relative to today
 * such as `-7d`, `-2w`, `-3mo` and `-1y`, by the local calendar.
 */
const readDay = (key: string, value: string, now: Date): Day => {
  const invalid = () =>
    new SearchConditionError(
      `"${value}" is not a date like 2026-01-31, today or -7d (${key})`
    );
  const absolute = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (absolute) {
    const [year, m, date] = absolute.slice(1).map(Number);
    const month = m - 1;
    if (month < 0 || month > 11 || date < 1 || date > daysInMonth(year, month))
      throw invalid();
    return { year, month, date };
  }
  const today = {
    year: now.getFullYear(),
    month: now.getMonth(),
    date: now.getDate()
  };
  if (value === 'today') return today;
  const relative = /^([+-]\d{1,6})(d|w|mo|y)$/.exec(value);
  if (!relative) throw invalid();
  return relativeUnits[relative[2]](today, Number(relative[1]));
};

/**
 * Returns the start of the day and of the next day, in the local time.
 * @throws {SearchConditionError} For invalid dates and those out of range.
 */
export const dayRange = (key: string, value: string, now = new Date()) => {
  const day = readDay(key, value, now);
  const start = toLocal(day);
  const end = toLocal({ ...day, date: day.date + 1 });
  if (start.getFullYear() < 1000 || end.getFullYear() > 9999)
    throw new SearchConditionError(`"${value}" is out of range (${key})`);
  return { start, end };
};

const isPattern = (pattern: SearchPattern) => pattern.length > 1;

/** `^…\z` because `$` also matches before a newline at the end */
const toRegExp = (pattern: SearchPattern) => ({
  $regex: '^' + pattern.map(escapeRegExp).join('[\\s\\S]*') + '\\z'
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
      const day = (value: string) => dayRange(term.key, value, now);
      switch (term.op) {
        case 'match': {
          const ranges = term.values.map(p => {
            if (isPattern(p)) throw cannot('A wildcard (*)');
            const { start, end } = day(p[0]);
            return { [path]: { $gte: toDate(start), $lt: toDate(end) } };
          });
          return ranges.length === 1 ? ranges[0] : { $or: ranges };
        }
        case 'range':
          return {
            [path]: {
              $gte: toDate(day(term.min).start),
              $lt: toDate(day(term.max).end)
            }
          };
        case '>':
          return { [path]: { $gte: toDate(day(term.value).end) } };
        case '>=':
          return { [path]: { $gte: toDate(day(term.value).start) } };
        case '<':
          return { [path]: { $lt: toDate(day(term.value).start) } };
        case '<=':
          return { [path]: { $lt: toDate(day(term.value).end) } };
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
