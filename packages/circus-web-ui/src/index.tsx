import React, { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import useLoginUser from '#utils/useLoginUser.ts';
import { router } from './router.tsx';

import { Provider as ReduxStoreProvider } from 'react-redux';
import { store, useAppSelector } from './store/index.ts';

import type { VolumeLoaderManager } from '@utrad-ical/circus-ui-kit';
import {
  createVolumeLoaderManager,
  VolumeLoaderFactoryContext
} from '@utrad-ical/circus-ui-kit';
import loginManager, { LoginManagerContext } from '#utils/loginManager.ts';
import './styles/foundation.css';

const VolumeLoaderFactoryProvider: React.FC<{
  children?: React.ReactNode;
}> = ({ children }) => {
  const server = useAppSelector(
    state => state.loginUser.data?.dicomImageServer
  );
  // The session cookie authenticates both HTTP and WebSocket requests to RS
  const provider = useMemo<VolumeLoaderManager>(
    () => (server ? createVolumeLoaderManager({ server }) : (null as any)),
    [server]
  );

  const currentProvider = useRef<VolumeLoaderManager>();
  useEffect(() => {
    if (currentProvider.current && currentProvider.current !== provider) {
      currentProvider.current.disconnect();
    }
    currentProvider.current = provider;
  }, [provider]);

  return (
    <VolumeLoaderFactoryContext.Provider value={provider}>
      {children}
    </VolumeLoaderFactoryContext.Provider>
  );
};

/** Applies the theme of the user */
const Theme: React.FC = () => {
  const user = useLoginUser();
  const isDarkMode = user && user.preferences.theme === 'mode_black';

  useEffect(() => {
    document.body.classList.toggle('dark', isDarkMode);
    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
  }, [isDarkMode]);

  return null;
};

// The login state is kept in the session cookie
const manager = loginManager('/', store.dispatch);

const TheApp: React.FC<{}> = () => {
  const [started, setStarted] = useState(false);

  useEffect(() => {
    // Check the login state by loading the user information
    manager.refreshUserInfo(true);
    setStarted(true);
  }, []);

  if (!started) return null;

  return (
    <LoginManagerContext.Provider value={manager}>
      <ReduxStoreProvider store={store}>
        <VolumeLoaderFactoryProvider>
          <Theme />
          <RouterProvider router={router} />
        </VolumeLoaderFactoryProvider>
      </ReduxStoreProvider>
    </LoginManagerContext.Provider>
  );
};

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <TheApp />
  </StrictMode>
);
