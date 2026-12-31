import { getConflictCode } from '@utrad-ical/circus-api-schema';
import createSpinner from './createSpinner.ts';

type RequestOptions = RequestInit & {
  /** Default: 200 JSON. Omit type for attachments, use null for an empty body. */
  expect?: { status: 200 | 201 | 204; type?: string | null } | 'any';
  duplex?: 'half';
};

export type AuthorizedFetch = (
  resource: string,
  init?: RequestOptions
) => Promise<Response>;

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;
  readonly code;

  constructor(status: number, data: unknown, url: string) {
    const { error, issues } = (data ?? {}) as {
      error?: unknown;
      issues?: unknown;
    };
    super(
      `HTTP error: ${status} from ${url}` +
        (typeof error === 'string' ? `\n${error}` : '') +
        (Array.isArray(issues) ? `\n${JSON.stringify(issues)}` : '')
    );
    this.status = status;
    this.data = data;
    this.code = getConflictCode(status, data);
  }
}

const checkResponse = async (
  res: Response,
  url: string,
  expect: RequestOptions['expect'] = { status: 200, type: 'application/json' }
) => {
  const type = res.headers
    .get('content-type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (res.status >= 400) {
    let data: unknown;
    if (type === 'application/json')
      data = await res.json().catch(() => undefined);
    else await res.body?.cancel();
    throw new ApiError(res.status, data, url);
  }
  const matches =
    expect === 'any'
      ? res.ok
      : res.status === expect.status && (!expect.type || expect.type === type);
  if (!matches) {
    await res.body?.cancel();
    const wanted =
      expect === 'any'
        ? '2xx'
        : [expect.status, expect.type].filter(Boolean).join(' ');
    throw new Error(
      `Unexpected response from ${url}: expected HTTP ${wanted}, received HTTP ${res.status}${type ? ' ' + type : ''}. Check the API endpoint and authentication settings.`
    );
  }
  if (expect !== 'any' && expect.type === null && res.body) {
    for await (const chunk of res.body) {
      if (chunk.length)
        throw new Error(
          `Unexpected response body from ${url}. Expected an empty response.`
        );
    }
  }
  return res;
};

const createAuthorizedFetch = (
  token: string,
  endpoint: string
): AuthorizedFetch => {
  if (!token.length || !endpoint.length)
    throw new Error('Invalid token or endpoint');
  const { origin } = new URL(endpoint);
  return async (resource, { expect, ...init } = {}) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(resource)) {
      if (new URL(resource).origin !== origin)
        throw new Error(`The URL must be on the API server (${origin}).`);
    } else {
      resource = endpoint + resource;
    }
    const headers = new Headers(init.headers);
    if (headers.has('Authorization'))
      throw new Error('Internal error: Authorization header cannot be set');
    headers.set('Authorization', `Bearer ${token}`);
    let res: Response;
    try {
      res = await fetch(resource, { ...init, headers, redirect: 'manual' });
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      throw new Error(
        `HTTP error: ${err.message}\nURL: ${resource}` +
          (err.cause ? `\nCause: ${err.cause}` : ''),
        { cause: err }
      );
    }
    return checkResponse(res, resource, expect);
  };
};

export const fetchWithSpinner = async (
  fetchInstance: AuthorizedFetch,
  message: string,
  url: string,
  init?: RequestOptions
) => {
  const spinner = createSpinner(message + '...');
  try {
    const res = await fetchInstance(url, init);
    spinner.stop(`${message}: Done`);
    return res;
  } catch (err) {
    spinner.stop(`${message}: Error`, true);
    throw err;
  }
};

export default createAuthorizedFetch;
