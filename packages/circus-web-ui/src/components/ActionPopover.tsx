import React, { type ReactNode, useContext, useId, useState } from 'react';
import classNames from 'classnames';
import Button from './Button.tsx';
import Icon from './Icon.tsx';
import Input from './Input.tsx';
import PopoverButton, {
  PopoverContext,
  type PopoverButtonProps
} from './PopoverButton.tsx';
import styles from './ActionPopover.module.css';

export const ActionPopover = (props: PopoverButtonProps) => (
  <PopoverButton
    noCaret
    {...props}
    popupRole="dialog"
    lazy
    popupClassName={styles.popup}
  />
);

type PanelProps = {
  heading?: string;
  icon?: string;
  tone?: 'default' | 'warning' | 'danger';
  children: ReactNode;
  className?: string;
  submitLabel?: string;
  cancelLabel?: string;
  disabled?: boolean;
  confirmation?: { heading: string; message: ReactNode; submitLabel: string };
  onSubmit?: () => void;
  onCancel?: () => void;
};

/** The content is mounted afresh each time the popover opens. */
export const PopoverPanel = (props: PanelProps) => {
  const {
    heading,
    icon,
    tone = 'default',
    children,
    className,
    submitLabel,
    cancelLabel = 'Cancel',
    disabled,
    onSubmit,
    onCancel,
    confirmation
  } = props;
  const { hide } = useContext(PopoverContext);
  const [confirming, setConfirming] = useState(false);
  if (confirming && confirmation && onSubmit)
    return (
      <ConfirmPanel
        heading={confirmation.heading}
        tone="warning"
        submitLabel={confirmation.submitLabel}
        onSubmit={onSubmit}
        onCancel={() => setConfirming(false)}
      >
        {confirmation.message}
      </ConfirmPanel>
    );
  const submit = () => {
    if (!onSubmit || disabled) return;
    if (confirmation) return setConfirming(true);
    onSubmit();
    hide();
  };
  return (
    <div
      className={classNames(
        styles.panel,
        tone !== 'default' && styles[tone],
        className
      )}
      onKeyDown={ev => {
        if (
          onSubmit &&
          ev.target instanceof HTMLInputElement &&
          ev.key === 'Enter' &&
          !ev.nativeEvent.isComposing
        ) {
          ev.preventDefault();
          submit();
        }
      }}
    >
      {heading && (
        <div className={styles.heading}>
          {icon && <Icon icon={icon} />} {heading}
          {!onSubmit && (
            <Button
              variant="link"
              size="xsmall"
              aria-label="Close"
              icon="material-close"
              onClick={hide}
            />
          )}
        </div>
      )}
      <div className={styles.body}>{children}</div>
      {onSubmit && (
        <div className={styles.actions}>
          <Button
            size="small"
            autoFocus={tone !== 'default'}
            onClick={onCancel ?? hide}
          >
            {cancelLabel}
          </Button>
          <Button
            size="small"
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={disabled}
            onClick={submit}
          >
            {submitLabel}
          </Button>
        </div>
      )}
    </div>
  );
};

export const ConfirmPanel = (
  props: Pick<
    PanelProps,
    'heading' | 'icon' | 'children' | 'onCancel' | 'cancelLabel'
  > & {
    submitLabel: string;
    onSubmit: () => void;
    tone?: 'warning' | 'danger';
  }
) => <PopoverPanel tone="danger" icon="material-warning" {...props} />;

export const NameEditor = (props: {
  heading: string;
  icon?: string;
  value: string;
  submitLabel?: string;
  validate?: (value: string) => string | null;
  note?: (value: string) => ReactNode;
  onSave: (name: string) => void;
  confirmation?: (name: string) => PanelProps['confirmation'];
}) => {
  const {
    heading,
    icon = 'material-edit_square',
    value,
    submitLabel = 'Rename',
    validate,
    note,
    onSave,
    confirmation
  } = props;
  const [name, setName] = useState(value);
  const error = validate?.(name);
  const noteId = useId();
  return (
    <PopoverPanel
      heading={heading}
      icon={icon}
      submitLabel={submitLabel}
      disabled={!!error}
      confirmation={confirmation?.(name)}
      onSubmit={() => onSave(name)}
    >
      <Input
        autoFocus
        aria-label={heading}
        aria-invalid={!!error}
        aria-describedby={note || error ? noteId : undefined}
        value={name}
        onFocus={ev => ev.target.select()}
        onChange={ev => setName(ev.target.value)}
      />
      {(note || error) && (
        <small id={noteId} className={error ? styles.error : undefined}>
          {error ?? note?.(name)}
        </small>
      )}
    </PopoverPanel>
  );
};
