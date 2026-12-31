import { getConflictCode } from '@utrad-ical/circus-api-schema';

export interface ApiResponse {
  status: number;
  headers: Headers;
  data: unknown;
}

export class ApiHttpError extends Error {
  readonly response: ApiResponse;

  constructor(response: ApiResponse) {
    super(`Request failed with status code ${response.status}`);
    this.name = 'ApiHttpError';
    this.response = response;
  }

  get code() {
    return getConflictCode(this.response.status, this.response.data);
  }
}

/** The API rejected the session (not logged in, or the session has expired) */
export const isSessionRejected = (err: unknown) =>
  err instanceof ApiHttpError &&
  err.response.status === 401 &&
  err.response.headers.has('WWW-Authenticate');

/**
 * A failure that does not tell whether the session is valid,
 * such as a network error or a server error.
 */
export const isTemporaryFailure = (err: unknown) =>
  err instanceof TypeError ||
  (err instanceof ApiHttpError && !isSessionRejected(err));
