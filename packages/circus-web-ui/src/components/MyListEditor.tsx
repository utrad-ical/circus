import React, { useState } from 'react';
import { myListIndicator, type MyList } from '@utrad-ical/circus-api-schema';
import { PopoverPanel } from './ActionPopover.tsx';
import Input from './Input.tsx';
import { indicatorNames, MyListIndicator } from './MyListIndicator.tsx';
import styles from './MyListEditor.module.css';

export type ListSettings = Pick<MyList, 'name' | 'indicator'>;

export const MyListEditor = (props: {
  list?: ListSettings;
  onSave: (settings: ListSettings) => void;
}) => {
  const { list, onSave } = props;
  const [name, setName] = useState(list?.name ?? '');
  const [indicator, setIndicator] = useState(list?.indicator ?? 'star');
  const valid = !!name.trim() && name.trim().length <= 64;
  return (
    <PopoverPanel
      heading={list ? 'Edit list' : 'Create new list'}
      icon="material-folder_open"
      disabled={!valid}
      onSubmit={() => onSave({ name: name.trim(), indicator })}
      submitLabel={list ? 'Save' : 'Create'}
    >
      <label className={styles.name}>
        List name
        <Input
          autoFocus
          value={name}
          onChange={ev => setName(ev.target.value)}
          onFocus={ev => ev.target.select()}
        />
      </label>
      {name.trim().length > 64 && <div>Use at most 64 characters.</div>}
      <fieldset className={styles.indicators}>
        <legend>Indicator</legend>
        {myListIndicator.options.map(value => (
          <label key={value} title={indicatorNames[value]}>
            <input
              type="radio"
              name="indicator"
              aria-label={indicatorNames[value]}
              checked={value === indicator}
              onChange={() => setIndicator(value)}
            />
            <MyListIndicator indicator={value} />
          </label>
        ))}
      </fieldset>
      <small>
        If an item belongs to several lists, the symbol farther right wins.
      </small>
    </PopoverPanel>
  );
};
