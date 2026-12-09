import {
  compileSearchQuery,
  parseSearchQuery,
  printSearchQuery,
  type SearchFields,
  type SearchNode
} from '@utrad-ical/circus-api-schema/searchQuery';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import React, { type FC, useEffect, useRef, useState } from 'react';
import Button from '#components/Button.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import { useAppDispatch, useAppSelector } from '#store/index.ts';
import * as searches from '#store/searches.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import type { PresetSearchName } from '#utils/searchPresets.ts';
import styles from './SearchPanel.module.css';

/**
 * Reads a query; an invalid one becomes an error to show.
 */
const parse = (
  query: string,
  schemaFields: SearchFields
): { node: SearchNode | null; error?: string } => {
  try {
    const node = parseSearchQuery(query);
    compileSearchQuery(node, schemaFields);
    return { node };
  } catch (err: any) {
    return { node: null, error: err.message };
  }
};

/**
 * The search condition of a search page.
 * The condition is kept in the URL (`?q=`) as text.
 */
const SearchPanel: FC<{
  searchName: PresetSearchName;
  resource: searches.SearchResource;
  defaultSort: string;
  fields: UiFields;
  schemaFields: SearchFields;
}> = props => {
  const { searchName, resource, defaultSort, fields, schemaFields } = props;

  const { presetName } = useParams({ strict: false });
  const { q } = useSearch({ strict: false }) as { q?: string };
  const navigate = useNavigate();
  const user = useLoginUser()!;
  const dispatch = useAppDispatch();
  const loginManager = useLoginManager();
  const search = useAppSelector(state => state.searches.searches[searchName]);

  const [query, setQuery] = useState(() => {
    if (q !== undefined) return q;
    if (presetName) {
      const presets = user.preferences[`${searchName}SearchPresets`] ?? [];
      const matched = presets.find(preset => preset.name === presetName);
      if (matched) return matched.query;
    }
    // Back to the page: the condition of the last search
    return search?.params.query ?? '';
  });
  const { node, error } = parse(query, schemaFields);

  /** The last query written to the URL */
  const written = useRef(q);

  const runSearch = (query: string) => {
    const { node } = parse(query, schemaFields);
    dispatch(
      searches.newSearch(searchName, {
        resource,
        query,
        filter: node ? compileSearchQuery(node, schemaFields) : {},
        sort: search?.params?.sort ?? defaultSort,
        ...(search?.params?.limit > 0 ? { limit: search.params.limit } : {}),
        page: 1
      })
    );
  };

  const writeUrl = (query: string) => {
    written.current = query || undefined;
    navigate({
      to: '.',
      search: (prev: object) => ({ ...prev, q: written.current }),
      replace: true
    } as any);
  };

  const changeQuery = (query: string) => {
    setQuery(query);
    runSearch(query);
    writeUrl(query);
  };

  // The first search; a condition from a preset is shown in the URL, too
  useEffect(() => {
    runSearch(query);
    if (query && q === undefined) writeUrl(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The URL changed from outside (e.g., a link to this page)
  useEffect(() => {
    if (q === written.current) return;
    written.current = q;
    setQuery(q ?? '');
    runSearch(q ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const handleChange = (node: SearchNode | null) =>
    changeQuery(printSearchQuery(node));

  const handleSavePresetClick = async () => {
    await dispatch(searches.savePreset(searchName, query));
    loginManager.refreshUserInfo(true);
  };

  return (
    <div className={styles.panel}>
      <div className={styles.bar}>
        <SearchConditionBar
          fields={fields}
          schemaFields={schemaFields}
          value={node}
          onChange={handleChange}
        />
        {error && (
          <div className={styles.error}>
            The condition could not be read: {error}
          </div>
        )}
      </div>
      <Button
        size="small"
        variant="link"
        icon="material-bookmark"
        disabled={!query}
        title="Save this condition as a preset"
        onClick={handleSavePresetClick}
      >
        Save
      </Button>
    </div>
  );
};

export default SearchPanel;
