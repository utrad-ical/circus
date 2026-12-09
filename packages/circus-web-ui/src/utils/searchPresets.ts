import type { UserPreferences } from '@utrad-ical/circus-api-schema';

type SearchPresetKey = Extract<keyof UserPreferences, `${string}SearchPresets`>;

export type PresetSearchName =
  SearchPresetKey extends `${infer Name}SearchPresets` ? Name : never;
