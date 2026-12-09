import React, { type FC, useState } from 'react';
import Input from '#components/Input.tsx';
import type { UiField, UiFields } from './model.ts';
import styles from './searchCondition.module.css';

/**
 * A list of fields to choose from, narrowed down by typing.
 */
const FieldPicker: FC<{
  fields: UiFields;
  onPick: (field: UiField) => void;
}> = props => {
  const { fields, onPick } = props;
  const [filter, setFilter] = useState('');

  const shown = fields.filter(f =>
    f.label.toLowerCase().includes(filter.trim().toLowerCase())
  );
  const categories = [...new Set(shown.map(f => f.category))];

  return (
    <div className={styles.fieldPicker}>
      <Input
        size="small"
        autoFocus
        value={filter}
        placeholder="Field"
        onChange={ev => setFilter(ev.target.value)}
        onKeyDown={ev => {
          if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && shown[0]) {
            ev.preventDefault();
            onPick(shown[0]);
          }
        }}
      />
      <div className={styles.fieldList}>
        {categories.map(category => (
          <section key={category}>
            <h4>{category}</h4>
            {shown
              .filter(f => f.category === category)
              .map(f => (
                <button key={f.key} type="button" onClick={() => onPick(f)}>
                  <span className={styles.field}>{f.label}</span>
                  <code>{f.key}</code>
                </button>
              ))}
          </section>
        ))}
        {shown.length === 0 && <div className={styles.muted}>No match</div>}
      </div>
    </div>
  );
};

export default FieldPicker;
