import type { UiField, UiFields } from '#components/searchCondition/model.ts';
import { statusLabels } from '#components/RevisionStatusBadge.tsx';
import { modalities } from '../modalities.ts';

const options = (values: string[]) =>
  Object.fromEntries(values.map(v => [v, v]));

const sexField: UiField = {
  key: 'sex',
  label: 'Sex',
  category: 'Patient',
  kind: 'select',
  options: { F: 'Female', M: 'Male', O: 'Other' },
  selectType: 'checkbox'
};

const patientFields: UiFields = [
  { key: 'patientId', label: 'Patient ID', category: 'Patient', kind: 'text' },
  {
    key: 'patientName',
    label: 'Patient name',
    category: 'Patient',
    kind: 'text',
    defaultMode: 'contains'
  },
  { key: 'age', label: 'Age', category: 'Patient', kind: 'number' },
  sexField
];

const modalityField = (category: string): UiField => ({
  key: 'modality',
  label: 'Modality',
  category,
  kind: 'select',
  options: options(modalities)
});

const date = (key: string, label: string, category: string): UiField => ({
  key,
  label,
  category,
  kind: 'date'
});

export const seriesUiFields = (domains: string[]): UiFields => [
  modalityField('Series'),
  {
    key: 'seriesDescription',
    label: 'Series description',
    category: 'Series',
    kind: 'text',
    defaultMode: 'contains'
  },
  { key: 'seriesUid', label: 'Series UID', category: 'Series', kind: 'text' },
  { key: 'studyUid', label: 'Study UID', category: 'Series', kind: 'text' },
  date('seriesDate', 'Series date', 'Series'),
  {
    key: 'domain',
    label: 'Domain',
    category: 'Series',
    kind: 'select',
    options: options(domains)
  },
  date('createdAt', 'Import date', 'Series'),
  date('updatedAt', 'Update date', 'Series'),
  ...patientFields
];

export const caseUiFields = (
  projects: { [projectId: string]: string },
  projectSelector: UiField['selector'],
  tags: string[]
): UiFields => [
  {
    key: 'projectId',
    label: 'Project',
    category: 'Case',
    kind: 'select',
    options: projects,
    selector: projectSelector
  },
  {
    key: 'status',
    label: 'Status',
    category: 'Case',
    kind: 'select',
    options: statusLabels,
    selectType: 'checkbox'
  },
  {
    key: 'tag',
    label: 'Tag',
    category: 'Case',
    kind: 'select',
    options: options(tags)
  },
  { key: 'caseId', label: 'Case ID', category: 'Case', kind: 'text' },
  { key: 'seriesUid', label: 'Series UID', category: 'Case', kind: 'text' },
  date('createdAt', 'Created', 'Case'),
  date('updatedAt', 'Updated', 'Case'),
  ...patientFields
];

export const pluginJobUiFields = (
  plugins: { [pluginId: string]: string },
  pluginSelector: UiField['selector'],
  statuses: string[]
): UiFields => [
  {
    key: 'pluginId',
    label: 'Plug-in',
    category: 'Job',
    kind: 'select',
    options: plugins,
    selector: pluginSelector
  },
  {
    key: 'status',
    label: 'Status',
    category: 'Job',
    kind: 'select',
    options: Object.fromEntries(statuses.map(s => [s, s.replace('_', ' ')])),
    selectType: 'checkbox'
  },
  { key: 'jobId', label: 'Job ID', category: 'Job', kind: 'text' },
  date('createdAt', 'Registered', 'Job'),
  date('finishedAt', 'Finished', 'Job'),
  modalityField('Series'),
  { key: 'seriesUid', label: 'Series UID', category: 'Series', kind: 'text' },
  { key: 'studyUid', label: 'Study UID', category: 'Series', kind: 'text' },
  date('seriesDate', 'Series date', 'Series'),
  ...patientFields
];
