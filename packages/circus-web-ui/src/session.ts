import loginManager from '#utils/loginManager.ts';
import { resetListState } from '#utils/searchList.ts';
import { loginUserQuery } from '#utils/useLoginUser.ts';
import { queryClient } from './queryClient.ts';

/** The login manager of the app. The login state is kept in the session cookie */
export const appLoginManager = loginManager('/', () => {
  // All but the login user, which says whether one is logged in
  const loginKey = loginUserQuery().queryKey[0];
  queryClient.removeQueries({ predicate: q => q.queryKey[0] !== loginKey });
  resetListState();
});
