import React, { useState } from 'react';
import { type Project, projectTags } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import Input from '#components/Input.tsx';
import ColorPicker from '#components/ColorPicker.tsx';
import { PhysicalTag } from '#components/Tag.tsx';
import { arrayOf, type Editor } from '#components/editorTypes.tsx';
import styles from './ProjectOptions.module.css';

type Tag = Project['tags'][number];

const newTagItem = (items: Tag[]) => {
  let num = 0;
  const name = (num: number) => 'Untitled' + (num === 0 ? '' : num);
  while (items.some(item => name(num) === item.name.trim())) num++;
  return { name: name(num), color: '#ff8888' };
};

const TagEditor: Editor<Tag> = props => {
  const { value, onChange, disabled } = props;
  const { name } = value;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '1em' }}>
      <Input
        style={{ width: 'auto' }}
        value={name}
        aria-label="Tag name"
        placeholder="Name"
        disabled={disabled}
        onChange={ev => onChange({ ...value, name: ev.target.value })}
        onBlur={() => {
          if (name !== name.trim()) onChange({ ...value, name: name.trim() });
        }}
      />
      <ColorPicker
        disabled={disabled}
        value={value.color ?? '#ffffff'}
        showColorCode
        onChange={color => onChange({ ...value, color })}
      />
      <span>
        Sample: <PhysicalTag name={name.trim()} color={value.color} />
      </span>
    </span>
  );
};

const Tags = arrayOf<Tag>(TagEditor, newTagItem);

const ProjectTagEditor: Editor<Tag[]> = props => {
  const { value, onChange, onValidate, disabled } = props;
  const [original] = useState(value);
  const removed = original.some(
    tag => !value.some(t => t.name.trim() === tag.name)
  );
  const validation = projectTags.safeParse(value);
  return (
    <>
      <Tags
        value={value}
        disabled={disabled}
        onChange={next => {
          onValidate?.(projectTags.safeParse(next).success);
          onChange(next);
        }}
      />
      {!validation.success && (
        <Alert variant="danger" className={styles.warning}>
          {validation.error.issues[0].message}
        </Alert>
      )}
      {removed && (
        <Alert variant="warning" className={styles.warning}>
          Removing or renaming a tag leaves the old name on existing cases. You
          can still view and remove it.
        </Alert>
      )}
    </>
  );
};

export default ProjectTagEditor;
