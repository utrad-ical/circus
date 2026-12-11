import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ApiHttpError,
  isSessionRejected,
  isTemporaryFailure
} from './apiHttpError.ts';

const error = (status: number, headers: HeadersInit = {}) =>
  new ApiHttpError({ status, headers: new Headers(headers), data: null });

test('tells a rejected session from a temporary failure', () => {
  const rejected = error(401, { 'WWW-Authenticate': 'Bearer' });
  assert.equal(isSessionRejected(rejected), true);
  assert.equal(isTemporaryFailure(rejected), false);
  for (const err of [
    error(500),
    error(502),
    error(403),
    new TypeError('fetch failed')
  ]) {
    assert.equal(isSessionRejected(err), false);
    assert.equal(isTemporaryFailure(err), true);
  }
  // Invalid data from the server is not a temporary failure
  assert.equal(isTemporaryFailure(new Error('invalid user data')), false);
});
