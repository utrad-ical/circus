import {
  printSearchQuery,
  type SearchNode
} from '@utrad-ical/circus-api-schema/searchQuery';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import React, { type FC, useEffect } from 'react';
import Button from '#components/Button.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import { useAppDispatch } from '#store/index.ts';
import * as searches from '#store/searchPresets.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import { type ListSearch, rememberSearch } from '#utils/searchList.ts';
import { type PresetSearchName, searchPages } from '#utils/searchPresets.ts';
import styles from './SearchPanel.module.css';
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
  const dispatch = useAppDispatch();
  const loginManager = useLoginManager();
  const { presetName, query, node, error } = useSearchCondition(searchName);

  // Opened again without a search; that of a preset is its condition
  const searchKey = JSON.stringify([search, query]);
  useEffect(() => {
    rememberSearch(searchName, {
      ...search,
      q: query || undefined,
      page: undefined
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchName, searchKey]);

  /** Searches with another condition, leaving the preset if any */
  const goTo = (query: string, replace = true) => {
    const next: ListSearch = {
      q: query || undefined,
      sort: search.sort,
      limit: search.limit
    };
    rememberSearch(searchName, next);
    navigate({ to: basePath, search: next, replace } as any);
  };

  const handleChange = (node: SearchNode | null) =>
    goTo(printSearchQuery(node));

  // On a preset page, Save is pressed; pressing it again removes the preset
  const handleSavePresetClick = async () => {
    if (presetName) {
      if (!(await dispatch(searches.deletePreset(searchName, presetName))))
        return;
      await loginManager.refreshUserInfo(true);
      goTo(query, false);
      return;
    }
    const saved = await dispatch(searches.savePreset(searchName, query));
    await loginManager.refreshUserInfo(true);
    if (saved)
      navigate({
        to: `${basePath}/preset/${encodeURIComponent(saved)}`,
        search: { sort: search.sort, limit: search.limit }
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
