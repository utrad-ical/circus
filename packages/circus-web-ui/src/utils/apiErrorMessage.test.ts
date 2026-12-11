import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiErrorMessage } from './apiErrorMessage.ts';
import { ApiHttpError } from './apiHttpError.ts';

const error = (status: number, data: unknown, headers: HeadersInit = {}) =>
  new ApiHttpError({ status, headers: new Headers(headers), data });

test('asks to log in again when the session is not valid', () => {
  const err = error(
    401,
    { error: 'Invalid token: access token has expired' },
    { 'WWW-Authenticate': 'Bearer error="invalid_token"' }
  );
  assert.equal(
    apiErrorMessage(err),
    'Authorization error. Please log-in again.'
  );
});

test('shows the reason for a lack of privilege', () => {
  const message = 'You do not have "executePlugin" privilege of this plugin.';
  assert.equal(apiErrorMessage(error(403, { error: message })), message);
  assert.equal(apiErrorMessage(error(401, { error: message })), message);
});

test('shows a general message without a reason', () => {
  for (const status of [401, 403]) {
    for (const data of [null, '', {}, { error: '' }]) {
      assert.equal(
        apiErrorMessage(error(status, data)),
        'You are not authorized to perform this operation.'
      );
    }
  }
});

test('keeps the messages for the other statuses', () => {
  assert.equal(apiErrorMessage(error(404, { error: 'x' })), 'Not found.');
  assert.match(
    apiErrorMessage(error(503, null)),
    /Unknown server error \(503\)/
  );
  assert.equal(
    apiErrorMessage(new TypeError('fetch failed')),
    'The server did not respond.'
  );
});
