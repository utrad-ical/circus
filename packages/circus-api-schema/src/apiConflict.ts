import { z } from 'zod';

export const apiConflict = z.strictObject({
  error: z.string(),
  code: z.enum([
    'IN_MY_LIST',
    'DUPLICATE_JOB',
    'SERIES_IN_CASE',
    'SERIES_IN_JOB',
    'JOB_ALREADY_STARTED'
  ])
});

export type ApiConflictCode = z.infer<typeof apiConflict>['code'];

export const getConflictCode = (status: number, data: unknown) =>
  status === 409 ? apiConflict.safeParse(data).data?.code : undefined;
