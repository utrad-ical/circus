import { store } from '#store/index.ts';
import loginManager from '#utils/loginManager.ts';
import { resetListState } from '#utils/searchList.ts';
import { queryClient } from './queryClient.ts';

/** The login manager of the app. The login state is kept in the session cookie */
export const appLoginManager = loginManager('/', store.dispatch, () => {
  queryClient.clear();
  resetListState();
});
