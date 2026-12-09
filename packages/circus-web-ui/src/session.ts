import { store } from '#store/index.ts';
import loginManager from '#utils/loginManager.ts';

/** The login manager of the app. The login state is kept in the session cookie */
export const appLoginManager = loginManager('/', store.dispatch);
