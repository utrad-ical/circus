import { ApiHttpError } from './apiHttpError.ts';

const statusMessages: Record<number, string> = {
  400: 'Bad request.',
  404: 'Not found.',
  500: 'Internal server error occurred. Please consult the administrator.'
};

/** The message shown when an API request fails */
export const apiErrorMessage = (err: unknown): string => {
  if (!(err instanceof ApiHttpError)) return 'The server did not respond.';
  const { status, headers, data } = err.response;
  // The API asks for authentication only when the session is not valid
  if (status === 401 && headers.has('WWW-Authenticate'))
    return 'Authorization error. Please log-in again.';
  if (status === 401 || status === 403) {
    const error = (data as { error?: unknown } | null)?.error;
    return typeof error === 'string' && error
      ? error
      : 'You are not authorized to perform this operation.';
  }
  return (
    statusMessages[status] ??
    `Unknown server error (${status}). Please consult the administrator.`
  );
};
