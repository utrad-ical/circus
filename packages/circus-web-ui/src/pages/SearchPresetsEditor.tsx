import type { PreferenceChange } from '#utils/preferenceQueue.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import React, { type FC, type ReactNode } from 'react';
import {
  ActionPopover,
  ConfirmPanel,
  NameEditor
} from '#components/ActionPopover.tsx';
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

const SearchPresetsEditor: FC<{
  value: UserPreferences;
  onChange: PreferenceChange;
  renderStatus: (key: keyof UserPreferences) => ReactNode;
}> = props => {
  const { value, onChange, renderStatus } = props;

  const update = (
    name: PresetSearchName,
    change: (presets: SearchPreset[]) => SearchPreset[]
  ) => {
    const key = `${name}SearchPresets` as const;
    onChange(key, change(value[key] ?? []));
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
              <span className={styles.status}>
                {renderStatus(`${kind.name}SearchPresets`)}
              </span>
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
                      <ActionPopover
                        size="xsmall"
                        title={
                          <>
                            <Icon icon="material-edit_square" /> Rename
                          </>
                        }
                        popupLabel="Rename search preset"
                        align="end"
                      >
                        <NameEditor
                          heading="Rename search preset"
                          value={preset.name}
                          validate={v =>
                            !v.trim()
                              ? 'Enter a name.'
                              : v !== preset.name &&
                                  presets.some(p => p.name === v)
                                ? 'Another preset has this name.'
                                : null
                          }
                          onSave={name => {
                            if (name !== preset.name)
                              update(kind.name, presets =>
                                presets.map(p =>
                                  p === preset ? { ...p, name } : p
                                )
                              );
                          }}
                        />
                      </ActionPopover>
                      <ActionPopover
                        size="xsmall"
                        title={
                          <>
                            <Icon icon="material-delete" /> Delete
                          </>
                        }
                        align="end"
                        popupLabel="Delete search preset"
                      >
                        <ConfirmPanel
                          heading="Delete search preset?"
                          submitLabel="Delete"
                          onSubmit={() =>
                            update(kind.name, presets =>
                              presets.filter(p => p !== preset)
                            )
                          }
                        >
                          Delete <strong>{preset.name}</strong> from your saved
                          search presets?
                        </ConfirmPanel>
                      </ActionPopover>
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
