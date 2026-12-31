import type { z } from 'zod';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';

export const getJson = async <T>(
  fetch: AuthorizedFetch,
  path: string,
  signal?: AbortSignal
): Promise<T> => {
  const response = await fetch(path, signal ? { signal } : undefined);
  return response.json() as Promise<T>;
};

export const jsonBody = (body: unknown) => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

/** Validate small write receipts, without revalidating entire cases or search pages. */
export const readReceipt = async <T>(
  response: Response,
  schema: z.ZodType<T>
): Promise<T> => {
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success)
    throw new Error(
      'Unexpected API response. Could not confirm the result of the request.'
    );
  return parsed.data;
};

export const create = async <T>(
  fetch: AuthorizedFetch,
  path: string,
  data: unknown,
  schema: z.ZodType<T>
) =>
  readReceipt(
    await fetch(path, {
      method: 'POST',
      ...jsonBody(data),
      expect: { status: 201, type: 'application/json' }
    }),
    schema
  );

export const patch = async (
  fetch: AuthorizedFetch,
  path: string,
  data: unknown
) =>
  fetch(path, { method: 'PATCH', ...jsonBody(data), expect: { status: 204 } });

export const remove = async (fetch: AuthorizedFetch, path: string) =>
  fetch(path, { method: 'DELETE', expect: { status: 204 } });
