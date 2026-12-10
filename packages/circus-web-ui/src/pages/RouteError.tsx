import type { FC } from 'react';
import React from 'react';
import type { ErrorComponentProps } from '@tanstack/react-router';
import Alert from '#components/Alert.tsx';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import {
  sessionUserChangedMessage,
  sessionUserChangedTag
} from '#utils/sessionUserCheck.ts';
import { useAtomValue } from 'jotai';
import { messagesAtom } from '#utils/messages.ts';

/** Thrown before loading a page when the user is not logged in */
export class NotLoggedInError extends Error {
  constructor() {
    super('Not logged in');
    this.name = 'NotLoggedInError';
  }
}

/** Thrown before loading a page when another tab has changed the user */
export class SessionUserChangedError extends Error {
  constructor() {
    super(sessionUserChangedMessage);
    this.name = 'SessionUserChangedError';
  }
}

const messageOf = (error: unknown) => {
  if (!(error instanceof ApiHttpError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const { status, data } = error.response;
  if (status === 404) return 'The requested data was not found.';
  if (status === 401 || status === 403) {
    return 'You do not have access to the requested data.';
  }
  const detail = (data as { error?: unknown } | undefined)?.error;
  return typeof detail === 'string' ? detail : error.message;
};

/** Shows an error that occurred while loading a page */
const RouteError: FC<ErrorComponentProps> = props => {
  const { error } = props;
  const reloadMessageShown = useAtomValue(messagesAtom).some(
    box => box.tag === sessionUserChangedTag
  );
  // `Application` asks the user to log in
  if (error instanceof NotLoggedInError) return null;
  // Shown here only if the message asking to reload the page was closed
  if (error instanceof SessionUserChangedError && reloadMessageShown) {
    return null;
  }
  return <Alert variant="danger">{messageOf(error)}</Alert>;
};

export default RouteError;
