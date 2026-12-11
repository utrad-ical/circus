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

export const patientInfoSearchOptions: { readonly [key: string]: string } = {
  'patientInfo.patientName': 'patient name',
  'patientInfo.patientId': 'patient ID',
  'patientInfo.age': 'patient age'
};

/** Makes the options of the sort order (e.g., `-createdAt`) */
export const makeSortOptions = (sortKeys: { [key: string]: string }) => {
  const options: { [key: string]: string } = {};
  Object.keys(sortKeys).forEach(k => {
    options[`-${k}`] = `${sortKeys[k]} desc`;
    options[k] = `${sortKeys[k]} asc`;
  });
  return options;
};

/** The search pages with a condition bar */
export const searchPages: {
  [name in PresetSearchName]: {
    path: '/browse/series' | '/browse/case' | '/browse/plugin-jobs';
    presetPath:
      | '/browse/series/preset/$presetName'
      | '/browse/case/preset/$presetName'
      | '/browse/plugin-jobs/preset/$presetName';
    endPoint: string;
    fields: SearchFields;
    defaultSort: string;
    sortOptions: { [sort: string]: string };
  };
} = {
  series: {
    path: '/browse/series',
    presetPath: '/browse/series/preset/$presetName',
    endPoint: 'series',
    fields: seriesSearchFields,
    defaultSort: '-createdAt',
    sortOptions: makeSortOptions({
      createdAt: 'series import time',
      updatedAt: 'series update time',
      seriesUid: 'series instance UID',
      seriesDate: 'series date',
      modality: 'modality',
      ...patientInfoSearchOptions
    })
  },
  case: {
    path: '/browse/case',
    presetPath: '/browse/case/preset/$presetName',
    endPoint: 'cases',
    fields: caseSearchFields,
    defaultSort: '-createdAt',
    sortOptions: makeSortOptions({
      createdAt: 'case create time',
      updatedAt: 'case updated time',
      projectId: 'project',
      ...patientInfoSearchOptions
    })
  },
  pluginJob: {
    path: '/browse/plugin-jobs',
    presetPath: '/browse/plugin-jobs/preset/$presetName',
    endPoint: 'plugin-jobs',
    fields: pluginJobSearchFields,
    defaultSort: '-createdAt',
    sortOptions: makeSortOptions({
      createdAt: 'job date',
      ...patientInfoSearchOptions
    })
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
