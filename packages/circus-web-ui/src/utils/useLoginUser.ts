import { queryOptions, useQuery } from '@tanstack/react-query';
import type {
  LoginInfoFull,
  UserPreferences
} from '@utrad-ical/circus-api-schema';
import { useCallback } from 'react';
import { queryClient } from '../queryClient.ts';
import { api } from './api.ts';
import { discardPatientInfo } from './patientInfoCache.ts';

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

export const useUserPreferences = (): [
  UserPreferences,
  (updates: UserPreferences) => Promise<void>
] => {
  const preferences = useLoginUser()?.preferences;
  const updatePreferences = useCallback(async (updates: UserPreferences) => {
    const before = getLoginUser()?.preferences.personalInfoView;
    setLoginUser(
      prev =>
        prev && { ...prev, preferences: { ...prev.preferences, ...updates } }
    );
    await api<unknown, UserPreferences>('preferences', {
      method: 'patch',
      data: updates
    });
    // The API now includes or omits the patient info accordingly
    if ('personalInfoView' in updates && updates.personalInfoView !== before)
      await discardPatientInfo(queryClient);
  }, []);

  return [preferences, updatePreferences];
};

export const useUserPreference = <T extends keyof UserPreferences>(
  key: T
): [UserPreferences[T], (value: UserPreferences[T]) => Promise<void>] => {
  const [preferences, updatePreferences] = useUserPreferences();
  const value = preferences[key];

  const setValue = useCallback(
    (value: UserPreferences[T]) => updatePreferences({ [key]: value }),
    [key, updatePreferences]
  );

  return [value, setValue];
};

export default useLoginUser;
