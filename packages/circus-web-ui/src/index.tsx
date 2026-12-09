import React, { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import useLoginUser from '#utils/useLoginUser.ts';
import { queryClient } from './queryClient.ts';
import { router } from './router.tsx';
import { appLoginManager as manager } from './session.ts';

import { Provider as ReduxStoreProvider } from 'react-redux';
import { store, useAppSelector } from './store/index.ts';

import type { VolumeLoaderManager } from '@utrad-ical/circus-ui-kit';
import {
  createVolumeLoaderManager,
  VolumeLoaderFactoryContext
} from '@utrad-ical/circus-ui-kit';
import { LoginManagerContext } from '#utils/loginManager.ts';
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
        <QueryClientProvider client={queryClient}>
          <VolumeLoaderFactoryProvider>
            <Theme />
            <RouterProvider router={router} />
          </VolumeLoaderFactoryProvider>
        </QueryClientProvider>
      </ReduxStoreProvider>
    </LoginManagerContext.Provider>
  );
};

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <TheApp />
  </StrictMode>
);
