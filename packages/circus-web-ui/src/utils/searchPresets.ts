import {
  caseSearchFields,
  compileSearchQuery,
  parseSearchQuery,
  pluginJobSearchFields,
  type SearchFields,
  type SearchNode,
  seriesSearchFields
} from '@utrad-ical/circus-api-schema/searchQuery';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';

type SearchPresetKey = Extract<keyof UserPreferences, `${string}SearchPresets`>;

export type PresetSearchName =
  SearchPresetKey extends `${infer Name}SearchPresets` ? Name : never;

/** The search pages with a condition bar */
export const searchPages: {
  [name in PresetSearchName]: {
    endPoint: string;
    fields: SearchFields;
    defaultSort: string;
  };
} = {
  series: {
    endPoint: 'series',
    fields: seriesSearchFields,
    defaultSort: '-createdAt'
  },
  case: {
    endPoint: 'cases',
    fields: caseSearchFields,
    defaultSort: '-createdAt'
  },
  pluginJob: {
    endPoint: 'plugin-jobs',
    fields: pluginJobSearchFields,
    defaultSort: '-createdAt'
  }
};

export type SearchPreset = NonNullable<
  UserPreferences['seriesSearchPresets']
>[number];

/** A saved preset; `undefined` if not found */
export const findPreset = (
  preferences: UserPreferences | undefined,
  searchName: PresetSearchName,
  presetName: string
): SearchPreset | undefined =>
  preferences?.[`${searchName}SearchPresets`]?.find(
    preset => preset.name === presetName
  );

/**
 * Reads a condition; an invalid one has no filter and an error to show.
 */
export const readCondition = (
  query: string,
  fields: SearchFields
): { node: SearchNode | null; filter?: object; error?: string } => {
  try {
    const node = parseSearchQuery(query);
    return { node, filter: node ? compileSearchQuery(node, fields) : {} };
  } catch (err: any) {
    return { node: null, error: err.message };
  }
};

/** The lists of the other pages, with the view in the URL */
export const listPages = {
  mySeriesList: { endPoint: 'series/list', defaultSort: '-createdAt' },
  myCaseList: { endPoint: 'cases/list', defaultSort: '-createdAt' },
  myPluginJobList: { endPoint: 'plugin-jobs/list', defaultSort: '-createdAt' },
  pluginJobQueue: { endPoint: 'plugin-job-queue', defaultSort: '-jobId' },
  globalJobQueue: {
    endPoint: 'admin/plugin-job-queue',
    defaultSort: '-createdAt'
  }
};
