import type { SearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import React, { type FC, useState } from 'react';
import Button from '#components/Button.tsx';
import Select from '#components/Select.tsx';
import FieldPicker from './FieldPicker.tsx';
import {
  chipText,
  type Item,
  itemToDraft,
  newDraft,
  type UiField,
  type UiFields
} from './model.ts';
import styles from './searchCondition.module.css';
import TermEditor from './TermEditor.tsx';
import TermLabel from './TermLabel.tsx';

export type Group = { op: 'and' | 'or'; items: Item[]; negated: boolean };

type View =
  | { type: 'list' }
  | { type: 'pick' }
  | { type: 'edit'; field: UiField; index: number | null };

/**
 * The editor of a group of conditions, shown in a popover.
 */
const GroupEditor: FC<{
  initial: Group;
  fields: UiFields;
  schemaFields: SearchFields;
  onApply: (group: Group) => void;
  onCancel: () => void;
}> = props => {
  const { initial, fields, schemaFields, onApply, onCancel } = props;
  const [group, setGroup] = useState(initial);
  const [view, setView] = useState<View>({ type: 'list' });

  if (view.type === 'pick')
    return (
      <div className={styles.editor}>
        <FieldPicker
          fields={fields}
          onPick={field => setView({ type: 'edit', field, index: null })}
        />
        <div className={styles.buttons}>
          <Button size="small" onClick={() => setView({ type: 'list' })}>
            Back
          </Button>
        </div>
      </div>
    );

  if (view.type === 'edit') {
    const { field, index } = view;
    return (
      <TermEditor
        field={field}
        initial={
          index === null
            ? newDraft(field)
            : itemToDraft(group.items[index], field)
        }
        schemaFields={schemaFields}
        applyCaption={index === null ? 'Add' : 'Apply'}
        onApply={item => {
          const items = [...group.items];
          if (index === null) items.push(item);
          else items[index] = item;
          setGroup({ ...group, items });
          setView({ type: 'list' });
        }}
        onCancel={() => setView({ type: 'list' })}
      />
    );
  }

  const handleEdit = (index: number) => {
    const field = fields.find(f => f.key === group.items[index].term.key)!;
    setView({ type: 'edit', field, index });
  };

  const handleRemove = (index: number) =>
    setGroup({ ...group, items: group.items.filter((_, i) => i !== index) });

  return (
    <div className={styles.editor}>
      <div className={styles.row}>
        Match
        <Select
          size="small"
          options={{
            or: 'any of (OR)',
            // Without NOT, the conditions would just join those outside
            and: { caption: 'all of (AND)', disabled: !group.negated }
          }}
          value={group.op}
          onChange={op => setGroup({ ...group, op })}
        />
      </div>
      {!group.negated && (
        <div className={styles.hint}>
          &ldquo;all of (AND)&rdquo; needs Exclude (NOT); conditions side by
          side are already combined with AND.
        </div>
      )}
      <ul className={styles.groupItems}>
        {group.items.map((item, i) => (
          <li key={i}>
            <button
              type="button"
              className={styles.groupItem}
              onClick={() => handleEdit(i)}
            >
              <TermLabel item={item} fields={fields} />
            </button>
            <Button
              size="xsmall"
              variant="link"
              icon="material-close"
              aria-label="Remove"
              onClick={() => handleRemove(i)}
            />
          </li>
        ))}
      </ul>
      <div>
        <Button
          size="small"
          variant="link"
          className={styles.action}
          icon="material-filter_plus"
          onClick={() => setView({ type: 'pick' })}
        >
          Add filter
        </Button>
      </div>
      <label className={styles.not}>
        <input
          type="checkbox"
          checked={group.negated}
          onChange={ev => {
            const negated = ev.target.checked;
            setGroup({ ...group, negated, op: negated ? group.op : 'or' });
          }}
        />
        Exclude (NOT)
      </label>
      <code className={styles.preview}>
        {chipText({ kind: 'group', ...group }) || ' '}
      </code>
      <div className={styles.buttons}>
        <Button size="small" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="small" variant="primary" onClick={() => onApply(group)}>
          Apply
        </Button>
      </div>
    </div>
  );
};

export default GroupEditor;
