import {
  docsSiteUrl,
  type SearchResponse
} from '@utrad-ical/circus-api-schema';
import {
  compileSearchQuery,
  parseSearchQuery,
  type SearchFields,
  SearchQueryError
} from '@utrad-ical/circus-api-schema/searchQuery';
import type { Command } from 'commander';
import easyTable from 'easy-table';
import type { CommandAction } from '../commands/CommandAction.ts';
import { int } from './commander-utils.ts';
import formatHelp from './formatHelp.ts';

const docsUrl = `${docsSiteUrl}/docs/users/search-conditions`;

/** Defines a `search` command; `examples` is shown in the help */
export const searchArgs =
  (what: string, fields: SearchFields, examples: string) =>
  (program: Command) =>
    program
      .command('search')
      .description(`Search ${what} by a search condition`)
      .argument('[condition]', 'search condition (quote it as one argument)')
      .option('--sort <field>', 'sort by this field; "-" first to reverse')
      .option('--limit <n>', 'number of results', int({ min: 1, max: 200 }))
      .option('--page <n>', 'page of results', int({ min: 1 }))
      .option('--ids', 'print only the IDs, one per line')
      .option('--json', 'print the response as JSON')
      // Conditions can start with "-" (e.g. "-modality:CT"),
      // so there are no short options
      .allowUnknownOption()
      .addHelpText(
        'after',
        formatHelp`
          This command searches ${what} and prints them as a table.
          Without a condition, all ${what} are listed, newest first.

          Fields: ${Object.keys(fields).join(', ')}

          How to write search conditions:
            field:value         exact match (case-sensitive)
            field:a,b           a or b
            field:>10  >=  <  <=  compare numbers and dates
            field:10..20        from 10 to 20 (inclusive)
            field:JOHN*         * matches any characters
            field:"two words"   quote values with spaces or ( ) , ..
            a:x b:y             both (AND)
            a:x OR b:y          either (uppercase OR)
            -a:x                exclude
            ( ... )             group
            Dates: 2026-01-31, today, -7d, -2w, -3mo, -1y

            Details: ${docsUrl}

        ${examples.trim()}
        `
      );

/** Prints the error in the condition with a mark under where it is */
const conditionError = (condition: string, err: SearchQueryError) => {
  const pointer = ' '.repeat(err.position) + '^';
  return new Error(`${err.message}\n  ${condition}\n  ${pointer}`);
};

/** The date of an ISO date string in the local time, for tables */
export const formatDate = (value: unknown, withTime = false) => {
  if (typeof value !== 'string') return '';
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime
    ? `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : date;
};

/**
 * Creates the action of a `search` command.
 * @param resource The API path, e.g. `series`.
 * @param fields The fields that can be used in conditions.
 * @param idOf Returns the ID of an item, for `--ids`.
 * @param row Returns the columns of the table for an item.
 */
export const searchAction =
  <T>(
    resource: string,
    fields: SearchFields,
    idOf: (item: T) => string,
    row: (item: T) => Record<string, unknown>
  ): CommandAction =>
  ({ getFetch }) =>
  async (
    condition: string | undefined,
    options: {
      sort?: string;
      limit?: number;
      page?: number;
      ids?: boolean;
      json?: boolean;
    }
  ) => {
    if (condition?.startsWith('--'))
      throw new Error(`Unknown option: ${condition}`);
    const text = condition ?? '';
    let filter: object;
    try {
      filter = compileSearchQuery(parseSearchQuery(text), fields);
    } catch (err) {
      if (err instanceof SearchQueryError) throw conditionError(text, err);
      throw err;
    }

    const params = new URLSearchParams();
    if (Object.keys(filter).length)
      params.set('filter', JSON.stringify(filter));
    if (options.sort) {
      const desc = options.sort.startsWith('-');
      const key = desc ? options.sort.slice(1) : options.sort;
      const field = Object.hasOwn(fields, key) ? fields[key].path : key;
      params.set('sort', JSON.stringify({ [field]: desc ? -1 : 1 }));
    }
    if (options.limit) params.set('limit', String(options.limit));
    if (options.page) params.set('page', String(options.page));
    const url = resource + (params.size ? '?' + params : '');

    // No spinner, which would mix with the IDs or JSON in stdout
    const res = await getFetch()(url);
    const result = (await res.json()) as SearchResponse<T>;

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (options.ids) {
      for (const item of result.items) console.log(idOf(item));
    } else if (result.items.length === 0) {
      console.log('No results.');
    } else {
      console.log(easyTable.print(result.items.map(row)));
      const first = (result.page - 1) * (options.limit ?? 20) + 1;
      const last = first + result.items.length - 1;
      console.log(`${first}-${last} of ${result.totalItems}`);
    }
  };
