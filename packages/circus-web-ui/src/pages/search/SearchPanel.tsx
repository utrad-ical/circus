import {
  printSearchQuery,
  type SearchNode
} from '@utrad-ical/circus-api-schema/searchQuery';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useAtomValue } from 'jotai';
import React, { type FC, useEffect } from 'react';
import Button from '#components/Button.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import { useLoginManager } from '#utils/loginManager.ts';
import {
  type ListSearch,
  presetOriginsAtom,
  rememberSearch,
  setPresetOrigin
} from '#utils/searchList.ts';
import { type PresetSearchName, searchPages } from '#utils/searchPresets.ts';
import styles from './SearchPanel.module.css';
import { deletePreset, savePreset } from './presetActions.ts';
import useSearchCondition from './useSearchCondition.ts';

/**
 * The search condition of a search page.
 * The condition is kept in the URL (`?q=`) as text.
 */
const SearchPanel: FC<{
  searchName: PresetSearchName;
  fields: UiFields;
}> = props => {
  const { searchName, fields } = props;
  const schemaFields = searchPages[searchName].fields;

  const search = useSearch({ strict: false }) as ListSearch;
  const pathname = useLocation({ select: l => l.pathname });
  /** The path of the search page without the preset */
  const basePath = pathname.replace(/\/preset\/[^/]*$/, '');
  const navigate = useNavigate();
  const loginManager = useLoginManager();
  const {
    presetName: pathPresetName,
    preset,
    query,
    node,
    error
  } = useSearchCondition(searchName);
  // An unknown preset (e.g., deleted) opens with an empty condition
  const presetName = preset ? pathPresetName : undefined;
  // Those of the preset, if not in the URL
  const sort = search.sort ?? preset?.sort;
  const limit = search.limit ?? preset?.limit;
  const presetOrigin = useAtomValue(presetOriginsAtom)[searchName];

  // Opened again without a search; that of a preset is its condition
  const searchKey = JSON.stringify([search, query, sort, limit]);
  useEffect(() => {
    rememberSearch(searchName, { q: query || undefined, sort, limit });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchName, searchKey]);

  /**
   * Searches with another condition, leaving the preset if any.
   * The preset left can be saved over later.
   */
  const goTo = (query: string, replace = true, origin = presetName) => {
    const next: ListSearch = { q: query || undefined, sort, limit };
    rememberSearch(searchName, next);
    if (presetName) setPresetOrigin(searchName, origin);
    navigate({ to: basePath, search: next, replace } as any);
  };

  const handleChange = (node: SearchNode | null) =>
    goTo(printSearchQuery(node));

  // On a preset page, Save is pressed; pressing it again removes the preset
  const handleSavePresetClick = async () => {
    if (presetName) {
      if (!(await deletePreset(searchName, presetName))) return;
      await loginManager.refreshUserInfo(true);
      goTo(query, false, undefined);
      return;
    }
    // The sort order and page size are saved, too, if not the defaults
    const saved = await savePreset(
      searchName,
      { query, sort, limit },
      presetOrigin
    );
    await loginManager.refreshUserInfo(true);
    if (saved)
      navigate({
        to: `${basePath}/preset/${encodeURIComponent(saved)}`
      } as any);
  };

  return (
    <div className={styles.panel}>
      <div>
        <SearchConditionBar
          fields={fields}
          schemaFields={schemaFields}
          value={node}
          onChange={handleChange}
          actions={
            <Button
              size="small"
              icon="material-bookmark"
              pressed={!!presetName}
              disabled={!presetName && (!query || !!error)}
              title={
                presetName
                  ? `Remove the preset "${presetName}"`
                  : 'Save this condition as a preset'
              }
              onClick={handleSavePresetClick}
            >
              Save
            </Button>
          }
        />
        {pathPresetName && !preset && (
          <div className={styles.error}>
            The preset &ldquo;{pathPresetName}&rdquo; was not found.
          </div>
        )}
        {error && (
          <div className={styles.error}>
            The condition could not be read: {error}
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchPanel;
