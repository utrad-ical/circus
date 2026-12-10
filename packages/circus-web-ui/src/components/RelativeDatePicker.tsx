import { format } from 'date-fns';
import React, { type FC, memo, useState } from 'react';
import Button, { type ButtonSize } from './Button.tsx';
import Calendar from './Calendar.tsx';
import NumberInput from './NumberInput.tsx';
import PopoverButton from './PopoverButton.tsx';
import Select from './Select.tsx';
import styles from './RelativeDatePicker.module.css';

export type RelativeDate =
  | null
  | string
  | [number, 'day' | 'week' | 'month' | 'year'];

type Mode = 'all' | 'absolute' | 'relative';

const dateFormat = 'yyyy-MM-dd';

const dateToString = (input: RelativeDate): string => {
  if (typeof input === 'string') return input;
  if (input === null) return '(All)';
  const [delta, unit] = input;
  if (unit === 'day') {
    if (delta === 0) return 'Today';
    if (delta === -1) return 'Yesterday';
  }
  const unitStr = Math.abs(delta) > 1 ? unit + 's' : unit;
  return delta < 0
    ? `${-delta} ${unitStr} ago`
    : `${delta} ${unitStr} from now`;
};

const unitCaptions = {
  day: 'days',
  week: 'weeks',
  month: 'months',
  year: 'years'
};

const modeOf = (value: RelativeDate): Mode =>
  value === null ? 'all' : Array.isArray(value) ? 'relative' : 'absolute';

const RelativeDatePicker: FC<{
  value: RelativeDate;
  onChange: (value: RelativeDate) => void;
  disabled?: boolean;
  size?: ButtonSize;
}> = props => {
  const { value, onChange, disabled, size } = props;
  const [mode, setMode] = useState<Mode>('all');
  // Kept when the number is changed (e.g., 3 months ago)
  const [amount, unit] = Array.isArray(value) ? value : [0, 'day' as const];

  const handleChangeMode = (mode: Mode) => {
    if (mode === 'relative') onChange([0, 'day']);
    else if (mode === 'all') onChange(null);
    else onChange(format(new Date(), dateFormat));
    setMode(mode);
  };

  return (
    <PopoverButton
      title={dateToString(value)}
      size={size}
      disabled={disabled}
      popupRole="dialog"
      onOpen={() => setMode(modeOf(value))}
    >
      <div className={styles.editor}>
        <div className={styles.modes}>
          {(['relative', 'absolute', 'all'] as Mode[]).map(m => (
            <Button
              key={m}
              size="xsmall"
              variant={mode === m ? 'primary' : 'default'}
              onClick={() => handleChangeMode(m)}
            >
              {m[0].toUpperCase() + m.slice(1)}
            </Button>
          ))}
        </div>
        {mode !== 'all' && (
          <div className={styles.switch}>
            {mode === 'relative' ? (
              <div className={styles.relative}>
                <NumberInput
                  size="small"
                  min={0}
                  value={-amount}
                  // Clearing the box keeps the previous value
                  onChange={v => v !== undefined && onChange([-v, unit])}
                />
                <Select
                  size="small"
                  options={unitCaptions}
                  value={unit}
                  onChange={unit => onChange([amount, unit])}
                />
                ago
              </div>
            ) : (
              <Calendar
                value={typeof value === 'string' ? value : undefined}
                onChange={onChange}
              />
            )}
          </div>
        )}
      </div>
    </PopoverButton>
  );
};

export default memo(RelativeDatePicker);
