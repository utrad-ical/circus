import React, { type ReactNode } from 'react';
import Tooltip from '#components/Tooltip.tsx';
import styles from './Shortcut.module.css';

export const Shortcut = (props: { children: string | number }) => (
  <kbd className={styles.key}>{props.children}</kbd>
);

export const ShortcutTooltip = (props: {
  label: string;
  shortcut: string;
  hint?: string;
  children: ReactNode;
}) => {
  const { label, shortcut, hint, children } = props;
  return (
    <Tooltip
      content={
        <>
          {label} <Shortcut>{shortcut}</Shortcut>
          {hint && <small className={styles.hint}>{hint}</small>}
        </>
      }
      delay={200}
    >
      {children}
    </Tooltip>
  );
};
