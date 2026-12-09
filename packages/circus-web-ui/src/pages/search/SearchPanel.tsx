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

  /** The query of the preset in the path, if any */
  const presetQuery = () => {
    if (!presetName) return undefined;
    const presets = user.preferences[`${searchName}SearchPresets`] ?? [];
    return presets.find(preset => preset.name === presetName)?.query;
  };

  // Back to the page without a condition: that of the last search
  const [query, setQuery] = useState(
    () => q ?? presetQuery() ?? search?.params.query ?? ''
  );
  const { node, error } = parse(query, schemaFields);

  /** The last query written to the URL */
  const written = useRef(q);

  const runSearch = (query: string) => {
    const { node, error } = parse(query, schemaFields);
    if (error) return; // Shown above the bar instead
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
    // Without `q`, a preset path would bring back the preset
    written.current = query || (presetName ? '' : undefined);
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

  // The URL changed from outside (e.g., a link to this page or the preset)
  const lastQ = useRef(q);
  useEffect(() => {
    if (q === lastQ.current) return;
    lastQ.current = q;
    if (q === written.current) return;
    const next = q ?? presetQuery() ?? '';
    setQuery(next);
    runSearch(next);
    if (q === undefined && next) writeUrl(next);
    else written.current = q;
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
              disabled={!query || !!error}
              title="Save this condition as a preset"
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
