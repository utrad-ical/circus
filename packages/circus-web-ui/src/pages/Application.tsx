import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import { CopyStatus } from '#components/CopyToClipboardButton.tsx';
import React, { Fragment } from 'react';
import { Link } from '@tanstack/react-router';
import MessageBox from './MessageBox.tsx';
import ErrorBoundary from '#components/ErrorBoundary.tsx';
import MainNav from './MainNav.tsx';
import { useLoginUserState } from '#utils/useLoginUser.ts';
import styles from './Application.module.css';

/**
 * The main application container.
 * The navigation bar is always visible, but the main page content is
 * visible only after we confirmed the user is currently logged-in with valid session.
 */
const Application: React.FC<{ children?: React.ReactNode }> = props => {
  const { user, isFetching: isUserFetching } = useLoginUserState();
  const isLoggedIn = user !== null;

  // The route checks the login state before loading the page,
  // so the page stays while the state is checked again
  const pageContentVisible = isLoggedIn;
  const notLoggedIn = !isUserFetching && !isLoggedIn;

  return (
    <Fragment>
      <MainNav />
      <ErrorBoundary>
        <div className="full-container">
          <CopyStatus />
          <MessageBox />
          {notLoggedIn && (
            <Alert variant="danger" className={styles.notLoggedIn}>
              You are not logged in, or your session has expired.
              <br />
              Please log in first.
              <div className={styles.loginButton}>
                <Link to="/">
                  <Button variant="primary">Login</Button>
                </Link>
              </div>
            </Alert>
          )}
        </div>
        <div className="page-container">
          {pageContentVisible && props.children}
        </div>
      </ErrorBoundary>
    </Fragment>
  );
};

export default Application;
