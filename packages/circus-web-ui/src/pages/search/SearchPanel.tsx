import {
  printSearchQuery,
  type SearchNode
} from '@utrad-ical/circus-api-schema/searchQuery';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useAtomValue } from 'jotai';
import React, { type FC, useEffect } from 'react';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import Tooltip from '#components/Tooltip.tsx';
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
  const { path, presetPath, fields: schemaFields } = searchPages[searchName];

  const search = useSearch({ strict: false }) as ListSearch;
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
  const presetAction = presetName
    ? `Remove search preset "${presetName}"`
    : 'Save as search preset';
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
  const goTo = (query: string, origin?: string) => {
    const next: ListSearch = { q: query || undefined, sort, limit };
    rememberSearch(searchName, next);
    if (presetName) setPresetOrigin(searchName, origin);
    // Keep the preset in history, then replace subsequent edits to the search.
    navigate({ to: path, search: next, replace: !presetName });
  };

  const handleChange = (node: SearchNode | null) =>
    goTo(printSearchQuery(node), presetName);

  // Clicking a saved bookmark removes the preset.
  const handleSavePresetClick = async () => {
    if (presetName) {
      if (!(await deletePreset(searchName, presetName))) return;
      await loginManager.refreshUserInfo(true);
      goTo(query);
      return;
    }
    // The sort order and page size are saved, too, if not the defaults
    const saved = await savePreset(
      searchName,
      { query, sort, limit },
      presetOrigin
    );
    await loginManager.refreshUserInfo(true);
    if (saved) navigate({ to: presetPath, params: { presetName: saved } });
  };

  return (
    <search className={styles.panel}>
      <Icon icon="material-search" className={styles.searchIcon} />
      <div>
        <SearchConditionBar
          fields={fields}
          schemaFields={schemaFields}
          value={node}
          onChange={handleChange}
          actions={
            <Tooltip content={presetAction} delay={200}>
              <Button
                size="small"
                variant="link"
                icon={
                  presetName ? 'material-bookmark-fill' : 'material-bookmark'
                }
                aria-label={presetAction}
                className={styles.bookmark}
                pressed={!!presetName}
                disabled={!presetName && (!query || !!error)}
                onClick={handleSavePresetClick}
              />
            </Tooltip>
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
    </search>
  );
};

export default SearchPanel;
