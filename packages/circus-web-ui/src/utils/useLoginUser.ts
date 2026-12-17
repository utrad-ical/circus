import { queryOptions, useQuery } from '@tanstack/react-query';
import type { LoginInfoFull } from '@utrad-ical/circus-api-schema';
import { queryClient } from '../queryClient.ts';

/**
 * The login user, `null` if not logged in.
 * Only `loginManager` loads it; the others read it.
 */
export const loginUserQuery = () =>
  queryOptions<LoginInfoFull | null>({
    queryKey: ['login-info'],
    queryFn: () => {
      throw new Error('Loaded by loginManager');
    },
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

/** Reads the login user outside React */
export const getLoginUser = () =>
  queryClient.getQueryData(loginUserQuery().queryKey) ?? null;

export const setLoginUser = (
  update: (prev: LoginInfoFull | null) => LoginInfoFull | null
) =>
  queryClient.setQueryData(loginUserQuery().queryKey, prev =>
    update(prev ?? null)
  );

/** The login user and whether it is being loaded */
export const useLoginUserState = () => {
  const { data, isFetching } = useQuery(loginUserQuery());
  return { user: data ?? null, isFetching, isLoaded: data !== undefined };
};

/**
 * The login user.
 * This assumes you are using this hook after a successful login.
 */
const useLoginUser = () => useLoginUserState().user!;

export default useLoginUser;
