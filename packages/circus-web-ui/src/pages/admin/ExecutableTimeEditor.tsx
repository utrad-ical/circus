import React from 'react';
import type { ExecutableTime } from '@utrad-ical/circus-api-schema';
import Button from '#components/Button.tsx';
import Switch from '#components/Switch.tsx';
import Input from '#components/Input.tsx';
import styles from './AutoRunAdmin.module.css';

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ExecutableTimeEditor = (props: {
  value: ExecutableTime;
  onChange: (value: ExecutableTime) => void;
}) => {
  const { value, onChange } = props;
  const { enabled, weekdays, start, end } = value;
  return (
    <div className={styles.row}>
      <label className={styles.scheduleToggle}>
        <Switch
          value={enabled}
          onChange={enabled => onChange({ ...value, enabled })}
        />
        Limit registration hours
      </label>
      {enabled && (
        <>
          <div className={styles.days}>
            {days.map((day, i) => {
              const selected = weekdays.includes(i);
              return (
                <Button
                  key={day}
                  size="small"
                  pressed={selected}
                  onClick={() =>
                    onChange({
                      ...value,
                      weekdays: selected
                        ? weekdays.filter(d => d !== i)
                        : [...weekdays, i]
                    })
                  }
                >
                  {day}
                </Button>
              );
            })}
          </div>
          <div className={styles.row}>
            <Input
              type="time"
              aria-label="Start time"
              value={start}
              onChange={e => onChange({ ...value, start: e.target.value })}
            />
            –{' '}
            <Input
              type="time"
              aria-label="End time"
              value={end}
              onChange={e => onChange({ ...value, end: e.target.value })}
            />
            {start &&
              end &&
              (start === end ? 'All day' : end < start ? 'Next day' : null)}
          </div>
        </>
      )}
    </div>
  );
};
export default ExecutableTimeEditor;
