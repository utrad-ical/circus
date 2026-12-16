import { confirm, prompt } from '#components/dialogs.tsx';
import { getLoginUser } from '#utils/useLoginUser.ts';
import type { PresetSearchName, SearchPreset } from '#utils/searchPresets.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import { api } from '#utils/api.ts';

/**
 * Saves a preset, asking its name; resolves to the name if saved.
 * Leave out the sort order and page size if they are the defaults.
 * `origin` is the preset the search came from, offered to be saved over.
 */
export const savePreset = async (
  searchName: PresetSearchName,
  search: Omit<SearchPreset, 'name'>,
  origin?: string
): Promise<string | undefined> => {
  const user = getLoginUser()!;
  const key = `${searchName}SearchPresets` as const;
  const presets = user.preferences[key];

  const exists = (name: string) =>
    !!presets?.some(preset => preset.name === name);
  const defaultName = origin && exists(origin) ? origin : undefined;
  const presetName = await prompt('Preset name', defaultName, {
    title: 'Save Search Preset',
    icon: 'material-bookmark',
    note: name =>
      exists(name)
        ? `The search preset "${name}" will be overwritten.`
        : 'A new search preset will be created.'
  });
  if (!presetName || !presetName.length) return;

  // Saving over the original preset needs no more confirmation
  if (presetName !== defaultName && exists(presetName)) {
    const message = `Overwrite the existing search preset "${presetName}"?`;
    if (!(await confirm(message))) return;
  }

  const newPresets = [
    { name: presetName, ...search },
    ...(presets ?? []).filter(preset => preset.name !== presetName)
  ];
  await api<unknown, UserPreferences>('preferences', {
    method: 'patch',
    data: { [key]: newPresets }
  });
  return presetName;
};

/** Removes a preset after asking; resolves to whether it was removed */
export const deletePreset = async (
  searchName: PresetSearchName,
  presetName: string
): Promise<boolean> => {
  const user = getLoginUser()!;
  const key = `${searchName}SearchPresets` as const;
  if (!(await confirm(`Remove search preset "${presetName}"?`))) return false;
  const presets = user.preferences[key] ?? [];
  await api<unknown, UserPreferences>('preferences', {
    method: 'patch',
    data: { [key]: presets.filter(preset => preset.name !== presetName) }
  });
  return true;
};
