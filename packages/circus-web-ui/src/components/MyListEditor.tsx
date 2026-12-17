import React, { useState } from 'react';
import { myListIndicator, type MyList } from '@utrad-ical/circus-api-schema';
import Button from './Button.tsx';
import { DialogBody, DialogFooter, DialogHeader } from './Dialog.tsx';
import { modal, type DialogContent } from './dialogs.tsx';
import Input from './Input.tsx';
import { indicatorNames, MyListIndicator } from './MyListIndicator.tsx';
import styles from './MyListEditor.module.css';

export type ListSettings = Pick<MyList, 'name' | 'indicator'>;

export const editMyList = (list?: ListSettings) => {
  const Editor: DialogContent<ListSettings | null> = ({ onResolve }) => {
    const [name, setName] = useState(list?.name ?? '');
    const [indicator, setIndicator] = useState(list?.indicator ?? 'star');
    const valid = !!name.trim() && name.trim().length <= 64;
    const submit = () => {
      if (valid) onResolve({ name: name.trim(), indicator });
    };
    return (
      <>
        <DialogHeader>{list ? 'Edit list' : 'Create new list'}</DialogHeader>
        <DialogBody>
          <label className={styles.name}>
            List name
            <Input
              data-autofocus
              value={name}
              onChange={ev => setName(ev.target.value)}
              onFocus={ev => ev.target.select()}
              onKeyDown={ev => {
                if (ev.key !== 'Enter' || ev.nativeEvent.isComposing) return;
                ev.preventDefault();
                submit();
              }}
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
        </DialogBody>
        <DialogFooter>
          <Button variant="primary" disabled={!valid} onClick={submit}>
            {list ? 'Save' : 'Create'}
          </Button>
          <Button variant="link" onClick={() => onResolve(null)}>
            Cancel
          </Button>
        </DialogFooter>
      </>
    );
  };
  return modal(Editor);
};
