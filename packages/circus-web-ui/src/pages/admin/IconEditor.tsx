import React from 'react';
import type { IconDefinition } from '@utrad-ical/circus-api-schema';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import type { Editor } from '#components/editorTypes.tsx';
import Icon from '#components/Icon.tsx';
import Select from '#components/Select.tsx';
import ColorPicker from '#components/ColorPicker.tsx';
import styles from './IconEditor.module.css';

const glyphs = [
  'stomach',
  'brain',
  'lung',
  'liver',
  'bone',
  'breast',
  'heart',
  'colon',
  'face',
  'abdomen',
  'joint',
  'kidney',
  'artery',
  'pancreas',
  'calc',
  'visualize',
  'measure',
  'cpu',
  'scanner',
  'atom',
  'person'
];

const Glyph = (props: { caption: string }) => {
  const { caption } = props;
  return (
    <span className={styles.glyph}>
      <Icon icon={`circus-b-${caption}`} />
      {caption === 'cpu' ? 'CPU' : caption}
    </span>
  );
};

const IconEditor: Editor<IconDefinition> = props => {
  const { value, onChange, disabled } = props;
  return (
    <div className={styles.editor}>
      <span className={styles.preview}>
        <BodyPartIcon icon={value} size="xl" />
      </span>
      <div className={styles.field} role="group" aria-label="Shape">
        <span>Shape</span>
        <Select
          block
          className={styles.shapes}
          value={value.glyph}
          options={glyphs}
          renderer={Glyph}
          disabled={disabled}
          onChange={glyph => onChange({ ...value, glyph })}
        />
      </div>
      {(['color', 'backgroundColor'] as const).map(key => {
        const label = key === 'color' ? 'Color' : 'Background';
        return (
          <div
            key={key}
            className={styles.field}
            role="group"
            aria-label={label}
          >
            <span>{label}</span>
            <ColorPicker
              boxPreview
              showColorCode
              value={value[key]}
              disabled={disabled}
              onChange={color => onChange({ ...value, [key]: color })}
            />
          </div>
        );
      })}
    </div>
  );
};

export default IconEditor;
