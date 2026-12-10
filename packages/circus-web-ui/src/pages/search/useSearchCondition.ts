import { useParams, useSearch } from '@tanstack/react-router';
import type { ListSearch } from '#utils/searchList.ts';
import {
  type PresetSearchName,
  findPreset,
  readCondition,
  searchPages
} from '#utils/searchPresets.ts';
import useLoginUser from '#utils/useLoginUser.ts';

/**
 * The condition of a search page: `?q=`, or that of the preset in the path.
 * An unknown preset has no condition.
 */
const useSearchCondition = (searchName: PresetSearchName) => {
  const { presetName } = useParams({ strict: false });
  const { q } = useSearch({ strict: false }) as ListSearch;
  const user = useLoginUser();
  const preset = presetName
    ? findPreset(user?.preferences, searchName, presetName)
    : undefined;
  const query = q ?? preset?.query ?? '';
  return {
    presetName,
    preset,
    query,
    ...readCondition(query, searchPages[searchName].fields)
  };
};

export default useSearchCondition;
