import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import React, { type FC } from 'react';
import Button from '#components/Button.tsx';
import { prompt } from '#components/dialogs.tsx';
import Icon from '#components/Icon.tsx';
import { defaultLimit } from '#components/ResultsView.tsx';
import {
  type PresetSearchName,
  type SearchPreset,
  searchPages
} from '#utils/searchPresets.ts';
import styles from './SearchPresetsEditor.module.css';

const kinds: { name: PresetSearchName; caption: string; icon: string }[] = [
  { name: 'series', caption: 'Series', icon: 'circus-series' },
  { name: 'case', caption: 'Case', icon: 'circus-case' },
  { name: 'pluginJob', caption: 'Plug-in job', icon: 'circus-job' }
];

/**
 * Renames and deletes the search presets of the user.
 * The changes are saved with the other preferences.
 */
const SearchPresetsEditor: FC<{
  value: UserPreferences;
  onChange: (value: UserPreferences) => void;
}> = props => {
  const { value, onChange } = props;

  const update = (
    name: PresetSearchName,
    change: (presets: SearchPreset[]) => SearchPreset[]
  ) => {
    const key = `${name}SearchPresets` as const;
    onChange({ ...value, [key]: change(value[key] ?? []) });
  };

  const handleRename = async (
    name: PresetSearchName,
    presets: SearchPreset[],
    preset: SearchPreset
  ) => {
    const newName = await prompt('New name of the preset', preset.name, {
      title: 'Rename',
      icon: 'material-edit_square',
      validator: v =>
        !v.trim()
          ? 'Enter a name.'
          : v !== preset.name && presets.some(p => p.name === v)
            ? 'Another preset has this name.'
            : null
    });
    if (!newName || newName === preset.name) return;
    update(name, presets =>
      presets.map(p => (p === preset ? { ...p, name: newName } : p))
    );
  };

  return (
    <div className={styles.root}>
      {kinds.map(kind => {
        const presets = value[`${kind.name}SearchPresets`] ?? [];
        const { sortOptions, defaultSort } = searchPages[kind.name];
        return (
          <section key={kind.name}>
            <h3 className={styles.kind}>
              <Icon icon={kind.icon} /> {kind.caption}
            </h3>
            {presets.length ? (
              <ul className={styles.list}>
                {presets.map(preset => (
                  <li key={preset.name} className={styles.preset}>
                    <span className={styles.name}>{preset.name}</span>
                    <span className={styles.query}>
                      {preset.query || (
                        <span className={styles.none}>(no condition)</span>
                      )}
                    </span>
                    <span className={styles.view}>
                      <Icon icon="material-swap_vert" />{' '}
                      {sortOptions[preset.sort ?? defaultSort] ?? preset.sort},{' '}
                      {preset.limit ?? defaultLimit} items
                    </span>
                    <span className={styles.tools}>
                      <Button
                        size="xsmall"
                        icon="material-edit_square"
                        onClick={() => handleRename(kind.name, presets, preset)}
                      >
                        Rename
                      </Button>
                      <Button
                        size="xsmall"
                        icon="material-delete"
                        onClick={() =>
                          update(kind.name, presets =>
                            presets.filter(p => p !== preset)
                          )
                        }
                      >
                        Delete
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={styles.empty}>No presets</div>
            )}
          </section>
        );
      })}
    </div>
  );
};

export default SearchPresetsEditor;
