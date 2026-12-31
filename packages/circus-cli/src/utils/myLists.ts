import { getJson } from './api.ts';
import type {
  LoginInfoFull,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import type { AuthorizedFetch } from './createAuthorizedFetch.ts';

export const listTypes = {
  series: 'series',
  case: 'clinicalCases',
  job: 'pluginJobs'
} as const satisfies Record<string, MyListResourceType>;

export const typeLabel = (type: MyListResourceType) =>
  type === 'series' ? 'series' : type === 'clinicalCases' ? 'case' : 'job';

export type ListInfo = Pick<LoginInfoFull, 'myLists' | 'sharedMyLists'>;

export const getLists = async (fetch: AuthorizedFetch, info?: ListInfo) => {
  const { myLists, sharedMyLists } =
    info ?? (await getJson<ListInfo>(fetch, 'login-info/full'));
  return [
    ...myLists.map(list => ({ ...list, owner: null })),
    ...sharedMyLists.map(({ owner, sharedMyList }) => ({
      ...sharedMyList,
      owner
    }))
  ];
};
