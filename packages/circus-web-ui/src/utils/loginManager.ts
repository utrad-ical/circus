import { isCancelledError } from '@tanstack/react-query';
import React, { useContext } from 'react';
import { createApiCaller } from './api.ts';
import { isTemporaryFailure } from './apiHttpError.ts';
import {
  broadcastSessionChange,
  isSessionUserChangedError,
  resetSessionUserChanged
} from './sessionUserCheck.ts';
import type {
  LoginInfo,
  LoginInfoFull,
  SessionCreate
} from '@utrad-ical/circus-api-schema';
import { loginUserQuery, setLoginUser } from './useLoginUser.ts';
import { queryClient } from '../queryClient.ts';

/**
 * Creates a loginManager.
 * The login state is kept in an HttpOnly session cookie set by the API server,
 * so it is shared by all tabs and is not visible from JavaScript.
 * The login user is kept by TanStack Query (`loginUserQuery`).
 * @param apiServer API server root string
 * @param clearUserData Discards the data read by the previous user
 */
const loginManager = (
  apiServer: string,
  clearUserData: () => void = () => {}
) => {
  const api = createApiCaller(apiServer);
  const sessionOptions = { checkUser: false, handleErrors: true };

  const checkServerIsLive = async () => {
    try {
      const res = await fetch(api.getBaseUrl() + 'status');
      await res.body?.cancel();
      return res.status === 200;
    } catch {
      return false;
    }
  };

  const startSession = async (data: SessionCreate) => {
    await api<unknown, SessionCreate>('session', {
      ...sessionOptions,
      method: 'POST',
      data
    });
    // The user may have changed; a request made before is of the old session
    await queryClient.cancelQueries(loginUserQuery());
    // Not kept even if the new user cannot be loaded now
    setLoginUser(() => null);
    clearUserData();
    resetSessionUserChanged();
    // Learn who we are now, and tell other tabs
    const userEmail = await loadFullUserInfo();
    if (userEmail) broadcastSessionChange(userEmail);
  };

  /**
   * Logs in with a user name and a password.
   */
  const tryAuthenticate = async (id: string, password: string) => {
    await startSession({ username: id, password });
  };

  /**
   * Logs in with a onetime password (onetime URL).
   * This replaces the session of the current user, if any.
   */
  const onetimeLogins = new Map<string, Promise<void>>();
  const tryOnetimeLogin = (onetime: string) => {
    // A onetime password works only once, so share the request in progress
    const existing = onetimeLogins.get(onetime);
    if (existing) return existing;
    const promise = startSession({ onetime }).finally(() =>
      onetimeLogins.delete(onetime)
    );
    onetimeLogins.set(onetime, promise);
    return promise;
  };

  const loggedOut = () => {
    setLoginUser(() => null);
    clearUserData();
  };

  const checkUserEmail = (user: LoginInfo) => {
    if (typeof user.userEmail !== 'string') {
      throw Error('Server did not respond with valid user data');
    }
    return user.userEmail;
  };

  /** Loads the full information, which (re)establishes the user of this tab */
  const loadFullUserInfo = async () => {
    try {
      const user = await queryClient.fetchQuery({
        ...loginUserQuery(),
        queryFn: async () => {
          const user = await api<LoginInfoFull>('login-info/full', {
            handleErrors: [401],
            checkUser: false
          });
          checkUserEmail(user);
          return user;
        },
        // Shares the request in progress, such as one from an effect run twice
        staleTime: 0
      });
      return user?.userEmail;
    } catch (err) {
      // Replaced by a request of a new session
      if (isCancelledError(err)) return;
      // Keep the state of this tab; the user is asked to reload the page
      if (isSessionUserChangedError(err)) return;
      // Keep the page; `api()` has shown the error
      if (isTemporaryFailure(err)) return;
      loggedOut();
    }
  };

  /** Checks the login state only */
  let checking: Promise<string | undefined> | undefined;
  const checkLoginState = () =>
    (checking ??= (async () => {
      try {
        const user = await api<LoginInfo>('login-info', {
          handleErrors: [401],
          checkUser: true
        });
        return checkUserEmail(user);
      } catch (err) {
        if (isSessionUserChangedError(err)) return;
        // Keep the page; `api()` has shown the error
        if (isTemporaryFailure(err)) return;
        loggedOut();
      }
    })().finally(() => (checking = undefined)));

  /** Loads the user information, or only checks the login state */
  const refreshUserInfo = (full = false) =>
    full ? loadFullUserInfo() : checkLoginState();

  const logout = async () => {
    await api('session', { ...sessionOptions, method: 'DELETE' });
    loggedOut();
    broadcastSessionChange(null);
  };

  return {
    checkServerIsLive,
    tryAuthenticate,
    tryOnetimeLogin,
    refreshUserInfo,
    logout
  };
};

export default loginManager;

export const LoginManagerContext = React.createContext<ReturnType<
  typeof loginManager
> | null>(null);

export const useLoginManager = () => {
  return useContext(LoginManagerContext)!;
};
