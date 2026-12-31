import { getJson } from './api.ts';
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
import { type Command, Option } from 'commander';
import { once } from 'node:events';
import easyTable from 'easy-table';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';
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
      .option('--mylist <id>', 'search within this My List')
      .addOption(new Option('--all', 'fetch every page').conflicts('page'))
      .option(
        '--limit <n>',
        'results per page, including with --all (max 200)',
        int({ min: 1, max: 200 })
      )
      .option('--page <n>', 'page of results', int({ min: 1 }))
      .option('--ids', 'print only the IDs, one per line')
      .addOption(
        new Option('--json', 'print the response as JSON').conflicts('ids')
      )
      // Conditions can start with "-" (e.g. "-modality:CT"),
      // so there are no short options
      .allowUnknownOption()
      .addHelpText(
        'after',
        formatHelp`
          This command searches ${what} and prints them as a table.
          By default, only the first 20 matches are shown. Use --all for every match.

          Fields: ${Object.keys(fields).join(', ')}
          Sort by any of these fields, or by addedToListAt with --mylist.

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

const idFields = {
  series: 'seriesUid',
  cases: 'caseId',
  'plugin-jobs': 'jobId'
};
type Resource = keyof typeof idFields;
interface SearchOptions {
  sort?: string;
  limit?: number;
  mylist?: string;
  all?: boolean;
  page?: number;
  ids?: boolean;
  json?: boolean;
}

/** Compile once so that relative dates keep the same bounds across pages. */
export const createSearch = <T>(
  resource: Resource,
  fields: SearchFields,
  condition: string,
  {
    sort,
    limit,
    mylist,
    stable
  }: Pick<SearchOptions, 'sort' | 'limit' | 'mylist'> & { stable?: boolean }
) => {
  if (mylist !== undefined && !mylist.trim())
    throw new Error('Specify a My List ID.');
  const params = new URLSearchParams();
  try {
    const filter = compileSearchQuery(parseSearchQuery(condition), fields);
    if (Object.keys(filter).length)
      params.set('filter', JSON.stringify(filter));
  } catch (err) {
    if (err instanceof SearchQueryError) throw conditionError(condition, err);
    throw err;
  }
  if (sort !== undefined || stable || mylist) {
    const order = sort ?? (mylist ? '-addedToListAt' : '-createdAt');
    const desc = order.startsWith('-');
    const key = desc ? order.slice(1) : order;
    const field = Object.hasOwn(fields, key) ? fields[key].path : key;
    if (key === 'addedToListAt') {
      if (!mylist)
        throw new Error('Sorting by addedToListAt requires --mylist.');
    } else if (!Object.values(fields).some(f => f.path === field)) {
      throw new Error(
        `Unknown sort field "${order}". Use --help to see available fields.`
      );
    }
    const keys: Record<string, number> = { [field]: desc ? -1 : 1 };
    // A whole list can have the same addedToListAt timestamp.
    if (stable || mylist) keys[idFields[resource]] ??= 1;
    params.set('sort', JSON.stringify(keys));
  }
  if (limit) params.set('limit', String(limit));
  const path = mylist
    ? resource + '/list/' + encodeURIComponent(mylist)
    : resource;
  return async (fetch: AuthorizedFetch, page?: number) => {
    const query = new URLSearchParams(params);
    if (page) query.set('page', String(page));
    return getJson<SearchResponse<T>>(
      fetch,
      path + (query.size ? '?' + query : '')
    );
  };
};

const write = async (text: string) => {
  if (!process.stdout.write(text)) await once(process.stdout, 'drain');
};

export const searchAction =
  <T>(
    resource: Resource,
    fields: SearchFields,
    idOf: (item: T) => string,
    row: (item: T) => Record<string, unknown>
  ): CommandAction =>
  ({ getFetch }) =>
  async (condition: string | undefined, options: SearchOptions) => {
    if (condition?.startsWith('--'))
      throw new Error(`Unknown option: ${condition}`);
    const { all, json, ids } = options;
    const limit = options.limit ?? (all ? 200 : undefined);
    const search = createSearch<T>(resource, fields, condition ?? '', {
      ...options,
      limit,
      stable: all
    });
    const fetch = getFetch();
    let count = 0;
    for (let page = 1; ; page++) {
      const result = await search(fetch, all ? page : options.page);
      const { items, totalItems } = result;
      if (all && result.page !== page)
        throw new Error(`Expected search page ${page}, got ${result.page}.`);
      if (json && !all) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      if (json) {
        if (!count) await write('{"items":[');
        if (items.length)
          await write((count ? ',' : '') + JSON.stringify(items).slice(1, -1));
      } else if (ids) {
        if (items.length) await write(items.map(idOf).join('\n') + '\n');
      } else if (items.length) {
        console.log(easyTable.print(items.map(row)));
        if (!all) {
          const first = (result.page - 1) * (limit ?? 20) + 1;
          console.log(`${first}-${first + items.length - 1} of ${totalItems}`);
        }
      }
      count += items.length;
      // Job search caps totalItems at 10,000, but later pages remain accessible.
      if (
        !all ||
        items.length < (limit ?? 200) ||
        (count >= totalItems &&
          (resource !== 'plugin-jobs' || totalItems < 10000))
      )
        break;
    }
    if (json) await write(`],"totalItems":${count},"page":1}\n`);
    else if (!ids && !count) console.log('No results.');
    else if (!ids && all) console.log(`${count} results.`);
  };
