import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { discardPatientInfo, mayHavePatientInfo } from './patientInfoCache.ts';

test('finds the cached data that may have patient info', () => {
  for (const key of [
    ['series', '1.2.3'],
    ['series', 'search', {}, {}],
    ['cases', 'search', {}, {}],
    ['plugin-jobs/list/abc', 'search', {}, {}]
  ]) {
    assert.equal(mayHavePatientInfo(key), true, JSON.stringify(key));
  }
  for (const key of [
    ['login-info'],
    ['preferences'],
    ['cases', 'abc'],
    ['plugins', 'p1'],
    ['admin/groups', 'page', {}]
  ]) {
    assert.equal(mayHavePatientInfo(key), false, JSON.stringify(key));
  }
});

test('discards only the data that may have patient info', async () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(['series', '1.2.3'], { patientInfo: {} });
  queryClient.setQueryData(['cases', 'search', {}, {}], { items: [] });
  queryClient.setQueryData(['login-info'], { userEmail: 'a@example.com' });
  queryClient.setQueryData(['cases', 'abc'], { caseId: 'abc' });
  await discardPatientInfo(queryClient);
  const keys = queryClient
    .getQueryCache()
    .getAll()
    .map(q => q.queryKey[0]);
  assert.deepEqual(keys.sort(), ['cases', 'login-info']);
});
