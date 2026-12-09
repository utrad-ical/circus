import type { SearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { format } from 'date-fns';
import React, {
  type FC,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState
} from 'react';
import Button from '#components/Button.tsx';
import DatePicker from '#components/DatePicker.tsx';
import Input from '#components/Input.tsx';
import MultiSelect from '#components/MultiSelect.tsx';
import Select from '#components/Select.tsx';
import {
  type CompareOp,
  chipText,
  type Draft,
  draftToItem,
  type Item,
  textModes,
  type UiField
} from './model.ts';
import styles from './searchCondition.module.css';

const compareOps: { [op in CompareOp]: string } = {
  '=': 'is',
  '>': '>',
  '>=': '≥',
  '<': '<',
  '<=': '≤',
  between: 'between'
};

const datePresets: { caption: string; op: CompareOp; a: string; b?: string }[] =
  [
    { caption: 'Today', op: '=', a: 'today' },
    { caption: 'Last 7 days', op: 'between', a: '-6d', b: 'today' },
    { caption: 'Last 30 days', op: 'between', a: '-29d', b: 'today' },
    { caption: 'Last year', op: 'between', a: '-1y', b: 'today' }
  ];

type BoxProps = {
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (ev: KeyboardEvent) => void;
};

const NumberInput: FC<BoxProps> = props => {
  const { value, onChange, onKeyDown } = props;
  return (
    <Input
      size="small"
      inputMode="decimal"
      value={value}
      onChange={ev => onChange(ev.target.value)}
      onKeyDown={onKeyDown}
    />
  );
};

/** A box for a date (`2026-01-01` or `-7d`) with a calendar */
const DateInput: FC<BoxProps> = props => {
  const { value, onChange, onKeyDown } = props;
  const isAbsolute = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return (
    <span className={styles.dateInput}>
      <Input
        size="small"
        value={value}
        placeholder="YYYY-MM-DD or -7d"
        onChange={ev => onChange(ev.target.value)}
        onKeyDown={onKeyDown}
      />
      <DatePicker
        size="small"
        value={isAbsolute ? value : format(new Date(), 'yyyy-MM-dd')}
        onChange={onChange}
      />
    </span>
  );
};

/**
 * The editor of one condition, shown in a popover.
 */
const TermEditor: FC<{
  field: UiField;
  initial: Draft;
  schemaFields: SearchFields;
  applyCaption?: string;
  onApply: (item: Item) => void;
  onCancel: () => void;
}> = props => {
  const {
    field,
    initial,
    schemaFields,
    applyCaption = 'Apply',
    onApply,
    onCancel
  } = props;
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // Keeps the focus in the popover when the field was chosen by a key
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement))
      ref.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, []);

  const update = (patch: Partial<Draft>) => {
    setDraft(d => ({ ...d, ...patch }));
    setError(null);
  };

  const result = draftToItem(draft, field, schemaFields);
  const preview =
    typeof result === 'string' ? '' : chipText({ kind: 'term', ...result });

  const handleApply = () => {
    if (typeof result === 'string') setError(result);
    else onApply(result);
  };

  const handleKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) {
      ev.preventDefault();
      handleApply();
    }
  };

  const valueEditor = () => {
    switch (field.kind) {
      case 'text':
        return (
          <div className={styles.row}>
            <Select
              size="small"
              options={Object.fromEntries(textModes)}
              value={draft.mode}
              onChange={mode => update({ mode })}
            />
            <Input
              size="small"
              autoFocus
              value={draft.text}
              placeholder="Separate values with commas"
              onChange={ev => update({ text: ev.target.value })}
              onKeyDown={handleKeyDown}
            />
          </div>
        );
      case 'select':
        if (field.selector) {
          const Selector = field.selector;
          return (
            <Selector
              value={draft.selected}
              onChange={selected => update({ selected })}
              noneText="(Choose)"
            />
          );
        }
        return (
          <MultiSelect
            type={field.selectType ?? 'dropdown'}
            options={field.options!}
            value={draft.selected}
            onChange={selected => update({ selected })}
            noneText="(Choose)"
          />
        );
      case 'number':
      case 'date': {
        const Box = field.kind === 'date' ? DateInput : NumberInput;
        return (
          <>
            {field.kind === 'date' && (
              <div className={styles.presets}>
                {datePresets.map(p => (
                  <Button
                    key={p.caption}
                    size="xsmall"
                    onClick={() => update({ op: p.op, a: p.a, b: p.b ?? '' })}
                  >
                    {p.caption}
                  </Button>
                ))}
              </div>
            )}
            <div className={styles.row}>
              <Select
                size="small"
                options={compareOps}
                value={draft.op}
                onChange={op => update({ op })}
              />
              <Box
                value={draft.a}
                onChange={a => update({ a })}
                onKeyDown={handleKeyDown}
              />
              {draft.op === 'between' && (
                <>
                  and
                  <Box
                    value={draft.b}
                    onChange={b => update({ b })}
                    onKeyDown={handleKeyDown}
                  />
                </>
              )}
            </div>
          </>
        );
      }
    }
  };

  return (
    <div ref={ref} className={styles.editor}>
      <div className={styles.editorTitle}>{field.label}</div>
      {valueEditor()}
      <label className={styles.not}>
        <input
          type="checkbox"
          checked={draft.negated}
          onChange={ev => update({ negated: ev.target.checked })}
        />
        Exclude (NOT)
      </label>
      {error ? (
        <div className={styles.error}>{error}</div>
      ) : (
        <code className={styles.preview}>{preview || ' '}</code>
      )}
      <div className={styles.buttons}>
        <Button size="small" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="small" variant="primary" onClick={handleApply}>
          {applyCaption}
        </Button>
      </div>
    </div>
  );
};

export default TermEditor;
