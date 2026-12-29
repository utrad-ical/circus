import { pluginJobStatus } from '../pluginJob.ts';
import type { SearchFields } from './compile.ts';

/** The fields of patient information, shared by series, cases and jobs */
const patientFields: SearchFields = {
  patientId: { path: 'patientInfo.patientId', type: 'text' },
  patientName: { path: 'patientInfo.patientName', type: 'text' },
  age: { path: 'patientInfo.age', type: 'number' },
  sex: { path: 'patientInfo.sex', type: 'choice', options: ['F', 'M', 'O'] }
};

/** The fields for searching series */
export const seriesSearchFields: SearchFields = {
  modality: { path: 'modality', type: 'text' },
  seriesUid: { path: 'seriesUid', type: 'text' },
  studyUid: { path: 'studyUid', type: 'text' },
  seriesDescription: { path: 'seriesDescription', type: 'text' },
  ...patientFields,
  seriesDate: { path: 'seriesDate', type: 'date' },
  domain: { path: 'domain', type: 'text' },
  createdAt: { path: 'createdAt', type: 'date' },
  updatedAt: { path: 'updatedAt', type: 'date' }
};

/** The fields for searching cases */
export const caseSearchFields: SearchFields = {
  caseId: { path: 'caseId', type: 'text' },
  seriesUid: { path: 'revisions.series.seriesUid', type: 'text' },
  projectId: { path: 'projectId', type: 'text' },
  tag: { path: 'tags', type: 'textArray' },
  status: { path: 'latestRevision.status', type: 'text' },
  ...patientFields,
  createdAt: { path: 'createdAt', type: 'date' },
  updatedAt: { path: 'updatedAt', type: 'date' }
};

/** The fields for searching plug-in jobs (series fields are of any series) */
export const pluginJobSearchFields: SearchFields = {
  jobId: { path: 'jobId', type: 'text' },
  pluginId: { path: 'pluginId', type: 'text' },
  status: { path: 'status', type: 'choice', options: pluginJobStatus.options },
  ...patientFields,
  seriesUid: { path: 'seriesUid', type: 'text' },
  studyUid: { path: 'studyUid', type: 'text' },
  modality: { path: 'modality', type: 'text' },
  seriesDate: { path: 'seriesDate', type: 'date' },
  createdAt: { path: 'createdAt', type: 'date' },
  updatedAt: { path: 'updatedAt', type: 'date' },
  finishedAt: { path: 'finishedAt', type: 'date' }
};
