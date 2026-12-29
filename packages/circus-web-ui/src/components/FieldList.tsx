import classnames from 'classnames';
import React, { type FC, type ReactNode } from 'react';
import CopyToClipboardButton from './CopyToClipboardButton.tsx';
import styles from './FieldList.module.css';

export const FieldList: FC<{
  className?: string;
  children: ReactNode;
}> = props => {
  const { className, children } = props;
  return <dl className={classnames(styles.fields, className)}>{children}</dl>;
};

export const Field: FC<{ label: string; children: ReactNode }> = props => {
  const { label, children } = props;
  if (children == null || children === '') return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
};

export const CopyableValue: FC<{ value: string; mono?: boolean }> = props => {
  const { value, mono } = props;
  return (
    <div className={classnames(styles.copyable, mono && styles.mono)}>
      <span>{value}</span>
      <CopyToClipboardButton size="xsmall" string={value} />
    </div>
  );
};
