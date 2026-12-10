import type { SearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import React, {
  type FC,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState
} from 'react';
import Button from '#components/Button.tsx';
import DateRangePicker from '#components/DateRangePicker.tsx';
import Input from '#components/Input.tsx';
import RelativeDatePicker, {
  type RelativeDate
} from '#components/RelativeDatePicker.tsx';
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

/** Dates are compared by the day */
const dateOps = { '=': 'on', '<': 'before', '>': 'after', between: 'between' };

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

const units = { d: 'day', w: 'week', mo: 'month', y: 'year' } as const;

/** `today`, `-7d`, `+7d` or `2026-01-01` for `RelativeDatePicker` */
const toRelativeDate = (value: string): RelativeDate => {
  if (value === 'today') return [0, 'day'];
  const m = /^([+-]\d+)(d|w|mo|y)$/.exec(value);
  if (m) return [Number(m[1]), units[m[2] as keyof typeof units]];
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

const fromRelativeDate = (date: RelativeDate): string => {
  if (date === null) return '';
  if (typeof date === 'string') return date;
  const [n, unit] = date;
  if (n === 0) return 'today';
  const short = Object.entries(units).find(([, u]) => u === unit)![0];
  return `${n < 0 ? '-' : '+'}${Math.abs(n)}${short}`;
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
        return (
          <div className={styles.row}>
            <Select
              size="small"
              options={compareOps}
              value={draft.op}
              onChange={op => update({ op })}
            />
            <NumberInput
              value={draft.a}
              onChange={a => update({ a })}
              onKeyDown={handleKeyDown}
            />
            {draft.op === 'between' && (
              <>
                and
                <NumberInput
                  value={draft.b}
                  onChange={b => update({ b })}
                  onKeyDown={handleKeyDown}
                />
              </>
            )}
          </div>
        );
      case 'date':
        return (
          <div className={styles.row}>
            <Select
              size="small"
              options={dateOps}
              value={draft.op}
              onChange={op => update({ op })}
            />
            {draft.op === 'between' ? (
              <DateRangePicker
                size="small"
                value={{
                  from: toRelativeDate(draft.a),
                  to: toRelativeDate(draft.b)
                }}
                onChange={({ from, to }) =>
                  update({ a: fromRelativeDate(from), b: fromRelativeDate(to) })
                }
              />
            ) : (
              <RelativeDatePicker
                size="small"
                value={toRelativeDate(draft.a)}
                onChange={date => update({ a: fromRelativeDate(date) })}
              />
            )}
          </div>
        );
    }
  };

  return (
    <div ref={ref} className={styles.editor}>
      <div className={styles.field}>{field.label}</div>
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
