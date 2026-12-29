import { ProjectPermissions } from './PermissionLinks.tsx';
import {
  defaultRevisionStatus,
  type Project,
  type ProjectCreate
} from '@utrad-ical/circus-api-schema';
import { selectEditor } from '#components/Select.tsx';
import EditorPage from './EditorPage.tsx';
import React from 'react';
import * as et from '#components/editorTypes.tsx';
import WindowPresetEditor from './WindowPresetEditor.tsx';
import TagEditor, { newTagItem } from './TagEditor.tsx';
import {
  RevisionStatusEditor,
  AllowedLabelTypesEditor
} from './ProjectOptions.tsx';
import AttributeSchemaEditor from './AttributeSchemaEditor.tsx';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import IconEditor from './IconEditor.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';

const windowPriorityOptions = [
  'dicom,preset,auto',
  'dicom,auto',
  'preset,dicom,auto',
  'preset,auto',
  'auto'
];

const listColumns: DataGridColumnDefinition<Project>[] = [
  {
    caption: 'Project Name',
    className: 'project-name',
    renderer: ({ value: project }) => (
      <span>
        <BodyPartIcon icon={project.icon} size="lg" />
        &ensp;
        {project.projectName}
      </span>
    )
  },
  { key: 'description', caption: 'Description' },
  { key: 'projectId', caption: 'Project ID' }
];

const makeEmptyItem = (): ProjectCreate => {
  return {
    projectName: 'untitled project',
    description: '',
    icon: { glyph: 'cpu', color: '#38761d', backgroundColor: '#ffffff' },
    windowPresets: [],
    windowPriority: 'dicom,preset,auto',
    tags: [],
    revisionStatus: defaultRevisionStatus,
    allowedLabelTypes: null,
    caseAttributesSchema: { type: 'object', properties: {}, required: [] },
    labelAttributesSchema: { type: 'object', properties: {}, required: [] }
  };
};

const editorProperties = [
  { key: 'projectName', caption: 'Project Name', editor: et.text() },
  { key: 'description', caption: 'Description', editor: et.text() },
  { key: 'icon', caption: 'Icon', editor: IconEditor },
  {
    key: 'windowPresets',
    caption: 'Window Presets',
    editor: et.arrayOf(WindowPresetEditor, {
      label: '',
      level: 0,
      width: 0
    })
  },
  {
    key: 'windowPriority',
    caption: 'Window Priority',
    editor: selectEditor(windowPriorityOptions)
  },
  {
    key: 'tags',
    caption: 'Tags',
    editor: et.arrayOf(TagEditor, newTagItem)
  },
  {
    key: 'revisionStatus',
    caption: 'Revision Status',
    editor: RevisionStatusEditor
  },
  {
    key: 'allowedLabelTypes',
    caption: 'Allowed Label Types',
    editor: AllowedLabelTypesEditor
  },
  {
    key: 'caseAttributesSchema',
    caption: 'Case Attribute Schema',
    editor: AttributeSchemaEditor
  },
  {
    key: 'labelAttributesSchema',
    caption: 'Label Attribute Schema',
    editor: AttributeSchemaEditor
  }
];

const ProjectAdmin: React.FC<{}> = props => {
  return (
    <EditorPage
      title="Projects"
      icon="material-school"
      resource={{ endPoint: 'admin/projects', primaryKey: 'projectId' }}
      editorProperties={editorProperties}
      listColumns={listColumns}
      listActions={ProjectPermissions}
      makeEmptyItem={makeEmptyItem}
    />
  );
};

export default ProjectAdmin;
