import { useBlocker } from '@tanstack/react-router';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import { isEqual } from 'lodash-es';
import { useMemo, useState } from 'react';
import { preferencesQuery } from '../queries.ts';
import { queryClient } from '../queryClient.ts';
import { api } from './api.ts';
import { ApiHttpError } from './apiHttpError.ts';
import { showMessage } from './messages.ts';
import { discardPatientInfo } from './patientInfoCache.ts';
import {
  createPreferenceQueue,
  type PreferenceKey
} from './preferenceQueue.ts';
import {
  hasSessionUserChanged,
  isSessionUserChangedError
} from './sessionUserCheck.ts';
import { getLoginUser, setLoginUser } from './useLoginUser.ts';

const savePreference = async (
  userEmail: string,
  key: PreferenceKey,
  value: UserPreferences[PreferenceKey]
) => {
  const current = () => getLoginUser()?.userEmail === userEmail;
  if (!current()) return false;
  let confirmed = value;
  try {
    await api('preferences', {
      method: 'PATCH',
      data: { [key]: value },
      handleErrors: true
    });
  } catch (err) {
    if (!current() || isSessionUserChangedError(err)) return false;
    confirmed = undefined;
    // The write may have succeeded before the connection failed.
    if (!(err instanceof ApiHttpError) || err.response.status >= 500) {
      try {
        const actual = await api<UserPreferences>('preferences', {
          handleErrors: true
        });
        confirmed = actual[key];
      } catch (readError) {
        if (isSessionUserChangedError(readError)) return false;
        // Keep the previous confirmed value in both caches.
      }
    }
  }
  if (!current()) return false;
  if (key === 'personalInfoView') await discardPatientInfo(queryClient);
  if (!current()) return false;
  if (confirmed !== undefined) {
    setLoginUser(
      user =>
        user && {
          ...user,
          preferences: { ...user.preferences, [key]: confirmed }
        }
    );
    queryClient.setQueryData(
      preferencesQuery().queryKey,
      prev => prev && { ...prev, [key]: confirmed }
    );
  }
  return isEqual(confirmed, value);
};

export const usePreferenceEditor = (stored: UserPreferences) => {
  const [pending, setPending] = useState<UserPreferences>({});
  const [saved, setSaved] = useState<Partial<Record<PreferenceKey, number>>>(
    {}
  );
  const [queue] = useState(() => {
    const userEmail = getLoginUser()!.userEmail;
    let version = 0;
    return createPreferenceQueue(
      (key, value) => savePreference(userEmail, key, value),
      (draft, key, ok) => {
        setPending(draft);
        const stamp = ok ? ++version : undefined;
        setSaved(prev => ({ ...prev, [key]: stamp }));
        if (
          !ok &&
          !(key in draft) &&
          !hasSessionUserChanged() &&
          getLoginUser()?.userEmail === userEmail
        ) {
          showMessage(
            'Could not save preferences. The previous setting was restored.',
            'danger',
            {
              tag: 'preferenceSave',
              short: true,
              dismissOnPageChange: false
            }
          );
        }
      }
    );
  });

  // Flush the slider and finish discarding patient data before the next loader.
  useBlocker({
    disabled: !Object.keys(pending).length,
    enableBeforeUnload: false,
    shouldBlockFn: async () => {
      await queue.flush();
      // Keep the current page if the visibility change did not go through.
      return (
        'personalInfoView' in pending &&
        pending.personalInfoView !==
          getLoginUser()?.preferences.personalInfoView
      );
    }
  });

  const value = useMemo(() => ({ ...stored, ...pending }), [stored, pending]);
  return { value, change: queue.change, saved };
};
