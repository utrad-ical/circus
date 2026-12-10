import { useParams, useSearch } from '@tanstack/react-router';
import type { ListSearch } from '#utils/searchList.ts';
import {
  type PresetSearchName,
  presetQuery,
  readCondition,
  searchPages
} from '#utils/searchPresets.ts';
import useLoginUser from '#utils/useLoginUser.ts';

/**
 * The condition of a search page: `?q=`, or that of the preset in the path.
 */
const useSearchCondition = (searchName: PresetSearchName) => {
  const { presetName } = useParams({ strict: false });
  const { q } = useSearch({ strict: false }) as ListSearch;
  const user = useLoginUser();
  const query =
    q ??
    (presetName ? presetQuery(user?.preferences, searchName, presetName) : '');
  return {
    presetName,
    query,
    ...readCondition(query, searchPages[searchName].fields)
  };
};

export default useSearchCondition;
