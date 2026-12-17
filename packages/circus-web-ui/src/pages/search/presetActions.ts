import { getLoginUser } from '#utils/useLoginUser.ts';
import type { PresetSearchName, SearchPreset } from '#utils/searchPresets.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import { api } from '#utils/api.ts';

export const savePreset = async (
  searchName: PresetSearchName,
  search: SearchPreset
) => {
  const key = `${searchName}SearchPresets` as const;
  const presets = getLoginUser()!.preferences[key] ?? [];
  await api<unknown, UserPreferences>('preferences', {
    method: 'patch',
    data: { [key]: [search, ...presets.filter(p => p.name !== search.name)] }
  });
};

export const deletePreset = async (
  searchName: PresetSearchName,
  presetName: string
) => {
  const user = getLoginUser()!;
  const key = `${searchName}SearchPresets` as const;
  const presets = user.preferences[key] ?? [];
  await api<unknown, UserPreferences>('preferences', {
    method: 'patch',
    data: { [key]: presets.filter(preset => preset.name !== presetName) }
  });
};
