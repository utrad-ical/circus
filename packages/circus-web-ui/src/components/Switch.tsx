import React, { type ReactNode, useId } from 'react';
import styles from './Switch.module.css';

type SwitchOptions = {
  'aria-label'?: string;
  offLabel?: ReactNode;
  onLabel?: ReactNode;
  offMessage?: ReactNode;
  onMessage?: ReactNode;
};

type SwitchControl = {
  value: boolean | undefined;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

export type SwitchProps = SwitchControl & SwitchOptions;

const Switch = (props: SwitchProps) => {
  const {
    value = false,
    onChange,
    disabled,
    offLabel,
    onLabel,
    offMessage,
    onMessage
  } = props;
  const id = useId();
  const message = value ? onMessage : offMessage;
  const side = (label: ReactNode, active: boolean) =>
    label == null ? null : active ? (
      <span>{label}</span>
    ) : (
      <label htmlFor={id}>{label}</label>
    );
  return (
    <span className={styles.root}>
      <span className={styles.control}>
        {side(offLabel, !value)}
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-label={props['aria-label']}
          aria-describedby={message ? id + '-message' : undefined}
          checked={value}
          disabled={disabled}
          onChange={event => onChange(event.target.checked)}
        />
        {side(onLabel, value)}
      </span>
      {message && <small id={id + '-message'}>{message}</small>}
    </span>
  );
};

export const switchEditor = (options: SwitchOptions) => {
  const SwitchEditor = (props: SwitchControl) => (
    <Switch {...options} {...props} />
  );
  return SwitchEditor;
};

export default Switch;
