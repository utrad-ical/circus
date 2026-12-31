import { writeApiResponse } from '../utils/output.ts';
import { fetchWithSpinner } from '../utils/createAuthorizedFetch.ts';
import type { CommandAction } from './CommandAction.ts';

interface Options {
  pretty: boolean;
  query?: string[];
}

const action: CommandAction = ({ getFetch }) => {
  return async (resource: string, option: Options) => {
    const { query: queries = [] } = option;
    const pretty = option.pretty && process.stdout.isTTY;

    if (queries.length) {
      const queryStr = queries
        .map(q => {
          const i = q.indexOf('=');
          if (i < 0) throw new Error(`Invalid query (must be key=value): ${q}`);
          return `${q.slice(0, i)}=${encodeURIComponent(q.slice(i + 1))}`;
        })
        .join('&');
      resource += (resource.includes('?') ? '&' : '?') + queryStr;
    }

    const fetch = getFetch();

    const res = pretty
      ? await fetchWithSpinner(fetch, `Fetching ${resource}`, resource, {
          expect: 'any'
        })
      : await fetch(resource, { expect: 'any' });
    await writeApiResponse(res, pretty);
  };
};

export default action;
