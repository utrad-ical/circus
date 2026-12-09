import Button from '#components/Button.tsx';
import Alert from '#components/Alert.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import type { FC } from 'react';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useLoginManager } from '#utils/loginManager.ts';

/**
 * A temporary screen that tries to authenticate a onetime password.
 */
const OneTimeLogin: FC = () => {
  const { pwd, redirect } = useSearch({ from: '/otp' });

  const loginManager = useLoginManager();
  const [error, setError] = useState<string>();
  const navigate = useNavigate();

  // Logging in with the onetime password replaces the session
  // of the current user (if any) on the server side
  useEffect(() => {
    (async () => {
      if (!pwd) {
        setError(
          'This login URL is invalid. Check you have copied it correctly.'
        );
        return;
      }
      try {
        await loginManager.tryOnetimeLogin(pwd);
      } catch (err: any) {
        if (err.response && err.response.status === 401) {
          setError('This onetime URL is invalid or has been expired.');
        } else {
          setError(
            'Unknown error. The CIRCUS API server may not be running. ' +
              'Please consult the administrator.'
          );
        }
        return;
      }
      // Only a path in this app (not `//example.com`)
      if (redirect && /^\/(?!\/)/.test(redirect)) navigate({ href: redirect });
      else navigate({ to: '/home' });
    })();
  }, [loginManager, pwd, redirect, navigate]);

  return (
    <div className="page-container">
      {error ? (
        <>
          <h1>Error</h1>
          <Alert variant="danger">
            <p>{error}</p>
            <div>
              <Link to="/">
                <Button>Manual Login</Button>
              </Link>
            </div>
          </Alert>
        </>
      ) : (
        <LoadingIndicator delay={500} />
      )}
    </div>
  );
};

export default OneTimeLogin;
