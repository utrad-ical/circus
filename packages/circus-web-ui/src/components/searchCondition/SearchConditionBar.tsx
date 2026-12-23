import {
  compileSearchQuery,
  parseSearchQuery,
  printSearchQuery,
  type SearchFields,
  type SearchNode
} from '@utrad-ical/circus-api-schema/searchQuery';
import classnames from 'classnames';
import React, {
  type FC,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useState
} from 'react';
import Button, { type ButtonVariant } from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import PopoverButton, { PopoverContext } from '#components/PopoverButton.tsx';
import Tooltip from '#components/Tooltip.tsx';
import FieldPicker from './FieldPicker.tsx';
import GroupEditor, { type Group } from './GroupEditor.tsx';
import {
  type Chip,
  chipsToNode,
  chipText,
  type Item,
  itemToDraft,
  newDraft,
  nodeToChips,
  type UiField,
  type UiFields
} from './model.ts';
import styles from './searchCondition.module.css';
import TermEditor from './TermEditor.tsx';
import TermLabel, { Not } from './TermLabel.tsx';

/** Renders the content only while open, so that it starts afresh each time */
const Popover: FC<{
  title: ReactNode;
  variant?: ButtonVariant;
  className?: string;
  children: (hide: () => void) => ReactNode;
}> = props => {
  const { title, variant, className, children } = props;
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <PopoverButton
      title={title}
      variant={variant}
      size="small"
      noCaret
      className={className}
      popupRole="dialog"
      onOpen={() => {
        setCount(c => c + 1);
        setOpen(true);
      }}
      onClose={() => setOpen(false)}
    >
      {open && <Content key={count}>{children}</Content>}
    </PopoverButton>
  );
};

const Content: FC<{ children: (hide: () => void) => ReactNode }> = props => {
  const { children } = props;
  const { hide } = useContext(PopoverContext);
  return <>{children(hide)}</>;
};

const GroupLabel: FC<{ group: Group; fields: UiFields }> = props => {
  const { group, fields } = props;
  return (
    <>
      {group.negated && <Not />}
      <span className={styles.op}>
        {group.op === 'or' ? 'any of (OR)' : 'all of (AND)'}
      </span>
      {group.items.map((item, i) => (
        <span key={i} className={styles.groupMember}>
          <TermLabel item={item} fields={fields} />
        </span>
      ))}
    </>
  );
};

/** Adds a condition: choose a field, then edit it */
const AddCondition: FC<{
  fields: UiFields;
  schemaFields: SearchFields;
  onAdd: (item: Item) => void;
  hide: () => void;
}> = props => {
  const { fields, schemaFields, onAdd, hide } = props;
  const [field, setField] = useState<UiField | null>(null);
  if (!field) return <FieldPicker fields={fields} onPick={setField} />;
  return (
    <TermEditor
      field={field}
      initial={newDraft(field)}
      schemaFields={schemaFields}
      applyCaption="Add"
      onApply={item => {
        onAdd(item);
        hide();
      }}
      onCancel={() => setField(null)}
    />
  );
};

export const SearchFrame = (props: { children: ReactNode }) => (
  <search className={styles.panel}>
    <Icon icon="material-search" className={styles.searchIcon} />
    <div>{props.children}</div>
  </search>
);

const emptyGroup: Group = { op: 'or', items: [], negated: false };

/**
 * Shows a search condition as chips that can be added, edited and removed.
 * The condition can also be written as text.
 */
const SearchConditionBar: FC<{
  fields: UiFields;
  schemaFields: SearchFields;
  value: SearchNode | null;
  onChange: (value: SearchNode | null) => void;
  /** Buttons placed after the others (e.g., saving a preset) */
  actions?: ReactNode;
  textPlaceholder?: string;
}> = props => {
  const {
    fields,
    schemaFields,
    value,
    onChange,
    actions,
    textPlaceholder = 'modality:CT age:>=40 (sex:F OR -seriesDate:<-1y)'
  } = props;
  const [text, setText] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);

  // A condition changed from outside (e.g., the URL) replaces the draft
  const printed = printSearchQuery(value);
  useEffect(() => setText(null), [printed]);

  const chips = nodeToChips(value, fields);
  const setChips = (chips: Chip[]) => onChange(chipsToNode(chips));
  const replace = (index: number, chip: Chip) =>
    setChips(chips.map((c, i) => (i === index ? chip : c)));
  const remove = (index: number) =>
    setChips(chips.filter((_, i) => i !== index));

  const startText = () => {
    setText(printSearchQuery(value));
    setTextError(null);
  };

  const applyText = () => {
    try {
      const node = parseSearchQuery(text ?? '');
      compileSearchQuery(node, schemaFields);
      onChange(node);
      setText(null);
    } catch (err: any) {
      setTextError(err.message);
    }
  };

  const handleTextKeyDown = (ev: KeyboardEvent) => {
    // Shift+Enter starts a new line
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) {
      ev.preventDefault();
      applyText();
    } else if (ev.key === 'Escape') {
      setText(null);
    }
  };

  if (text !== null) {
    return (
      <div className={styles.bar}>
        <div className={styles.textRow}>
          <textarea
            autoFocus
            rows={1}
            className={styles.textInput}
            value={text}
            aria-invalid={textError ? true : undefined}
            placeholder={textPlaceholder}
            onChange={ev => {
              setText(ev.target.value);
              setTextError(null);
            }}
            onKeyDown={handleTextKeyDown}
          />
          <Button onClick={() => setText(null)}>Cancel</Button>
          <Button variant="primary" onClick={applyText}>
            Apply
          </Button>
        </div>
        {textError && <div className={styles.error}>{textError}</div>}
      </div>
    );
  }

  const renderChip = (chip: Chip, index: number) => {
    switch (chip.kind) {
      case 'term':
        return (
          <Popover
            className={styles.chipButton}
            title={<TermLabel item={chip} fields={fields} />}
          >
            {hide => {
              const field = fields.find(f => f.key === chip.term.key)!;
              return (
                <TermEditor
                  field={field}
                  initial={itemToDraft(chip, field)}
                  schemaFields={schemaFields}
                  onApply={item => {
                    replace(index, { kind: 'term', ...item });
                    hide();
                  }}
                  onCancel={hide}
                />
              );
            }}
          </Popover>
        );
      case 'group':
        return (
          <Popover
            className={styles.chipButton}
            title={<GroupLabel group={chip} fields={fields} />}
          >
            {hide => (
              <GroupEditor
                initial={chip}
                fields={fields}
                schemaFields={schemaFields}
                onApply={group => {
                  replace(index, { kind: 'group', ...group });
                  hide();
                }}
                onCancel={hide}
              />
            )}
          </Popover>
        );
      case 'text':
        return (
          <Button
            size="small"
            className={styles.chipButton}
            title="Edit as text"
            onClick={startText}
          >
            <code className={styles.value}>{chipText(chip)}</code>
          </Button>
        );
    }
  };

  return (
    <div className={styles.bar}>
      <div className={styles.chips}>
        {chips.map((chip, i) => (
          <span
            key={i}
            className={classnames(
              styles.chip,
              chip.kind === 'group' && styles.group
            )}
          >
            {renderChip(chip, i)}
            <button
              type="button"
              className={styles.remove}
              aria-label="Remove"
              onClick={() => remove(i)}
            >
              <Icon icon="material-close" size="sm" />
            </button>
          </span>
        ))}
        <div className={styles.additions}>
          <Popover
            variant="link"
            className={styles.action}
            title={
              <>
                <Icon icon="material-filter_plus" />
                Add filter
              </>
            }
          >
            {hide => (
              <AddCondition
                fields={fields}
                schemaFields={schemaFields}
                onAdd={item => setChips([...chips, { kind: 'term', ...item }])}
                hide={hide}
              />
            )}
          </Popover>
          <Popover
            variant="link"
            className={styles.action}
            title={
              <>
                <Icon icon="material-data_object" />
                Add group
              </>
            }
          >
            {hide => (
              <GroupEditor
                initial={emptyGroup}
                fields={fields}
                schemaFields={schemaFields}
                onApply={group => {
                  setChips([...chips, { kind: 'group', ...group }]);
                  hide();
                }}
                onCancel={hide}
              />
            )}
          </Popover>
        </div>
        {chips.length > 1 && (
          <Button
            size="small"
            variant="link"
            className={styles.action}
            icon="material-close"
            onClick={() => onChange(null)}
          >
            Clear all
          </Button>
        )}
        <span className={styles.tools}>
          <Tooltip content="Edit conditions as text" delay={200}>
            <Button
              size="small"
              variant="link"
              icon="material-edit_square"
              aria-label="Edit conditions as text"
              onClick={startText}
            />
          </Tooltip>
          {actions}
        </span>
      </div>
    </div>
  );
};

export default SearchConditionBar;
