import React, { type ReactNode, useContext } from 'react';
import Button from './Button.tsx';
import DropdownButton from './DropdownButton.tsx';
import Icon from './Icon.tsx';
import MenuItem from './MenuItem.tsx';
import { PopoverContext } from './PopoverButton.tsx';
import styles from './BulkEditMenu.module.css';

export const BulkEditMenu = (props: {
  id: string;
  label: string;
  icon: string;
  count: number;
  disabled?: boolean;
  children: ReactNode;
}) => {
  const { id, label, icon, count, disabled, children } = props;
  return (
    <DropdownButton
      id={id}
      disabled={disabled}
      aria-label={label}
      className={styles.trigger}
      size="small"
      title={<Icon icon={icon} />}
    >
      <MenuItem header>
        {label} · {count} selected
      </MenuItem>
      {children}
    </DropdownButton>
  );
};

export const BulkEditRow = (props: {
  children: ReactNode;
  addLabel: string;
  removeLabel: string;
  disableAdd?: boolean;
  disableRemove?: boolean;
  onChange: (operation: 'add' | 'remove') => void;
}) => {
  const {
    children,
    addLabel,
    removeLabel,
    disableAdd,
    disableRemove,
    onChange
  } = props;
  const { hide } = useContext(PopoverContext);
  return (
    <li className={styles.row} role="none">
      <span className={styles.label}>{children}</span>
      <span className={styles.actions}>
        {(['add', 'remove'] as const).map(operation => {
          const add = operation === 'add';
          const label = add ? addLabel : removeLabel;
          const disabled = add ? disableAdd : disableRemove;
          return (
            <Button
              key={operation}
              role="menuitem"
              tabIndex={-1}
              aria-label={label}
              title={label}
              disabled={disabled}
              aria-disabled={disabled}
              size="small"
              icon={add ? 'material-add' : 'material-remove'}
              onClick={() => {
                hide();
                onChange(operation);
              }}
            />
          );
        })}
      </span>
    </li>
  );
};
