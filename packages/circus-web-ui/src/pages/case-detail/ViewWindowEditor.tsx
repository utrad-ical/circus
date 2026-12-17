import React, { useContext, useLayoutEffect, useState } from 'react';
import type { Project, UserPreferences } from '@utrad-ical/circus-api-schema';
import type { ViewWindow } from '@utrad-ical/circus-rs';
import { PopoverPanel } from '#components/ActionPopover.tsx';
import { PopoverContext } from '#components/PopoverButton.tsx';
import Button from '#components/Button.tsx';
import Input from '#components/Input.tsx';
import useKeyboardShortcut from '#utils/useKeyboardShortcut.ts';
import { Shortcut } from './Shortcut.tsx';
import styles from './ViewWindowEditor.module.css';

type WindowScope = NonNullable<UserPreferences['windowPropagationScope']>;
type WindowPreset = Project['windowPresets'][number];
export type ChangeWindow = (
  value: ViewWindow,
  scope: WindowScope,
  preview?: boolean
) => void;

const targets = [
  ['all', 'All viewers'],
  ['series', 'Per series'],
  ['viewer', 'Per viewer']
] as const;

// Keep the shortcuts active when the popover is closed.
export const WindowShortcut = (props: {
  shortcut: string;
  preset: WindowPreset;
  scope: WindowScope;
  onApply: ChangeWindow;
  disabled?: boolean;
}) => {
  const { shortcut, preset, scope, onApply, disabled } = props;
  useKeyboardShortcut(disabled ? undefined : shortcut, () =>
    onApply({ level: preset.level, width: preset.width }, scope)
  );
  return null;
};

const ViewWindowEditor = (props: {
  initialValue: ViewWindow;
  presets: WindowPreset[];
  scope: WindowScope;
  onScopeChange: (scope: WindowScope) => void;
  onApply: ChangeWindow;
  onDismiss: (restore: boolean) => void;
}) => {
  const { initialValue, presets, scope, onScopeChange, onApply, onDismiss } =
    props;
  const { hide } = useContext(PopoverContext);
  const [draft, setDraft] = useState(() => ({
    level: String(initialValue.level),
    width: String(initialValue.width)
  }));
  const [lastValid, setLastValid] = useState<ViewWindow>();

  // Native popovers also close on Escape when focus has left the inputs.
  useLayoutEffect(() => {
    let restore = false;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.isComposing && !ev.defaultPrevented)
        restore = true;
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      onDismiss(restore);
    };
  }, [onDismiss]);

  const change = (next: typeof draft) => {
    setDraft(next);
    const level = Number(next.level);
    const width = Number(next.width);
    if (
      !next.level ||
      !Number.isFinite(level) ||
      !Number.isFinite(width) ||
      width <= 0
    )
      return;
    const value = { level, width };
    setLastValid(value);
    onApply(value, scope, true);
  };

  return (
    <PopoverPanel className={styles.window}>
      {presets.length > 0 && (
        <div className={styles.presets}>
          {presets.map(({ level, width, label }, i) => (
            <Button
              key={i}
              onClick={() => {
                onApply({ level, width }, scope);
                hide();
              }}
            >
              <strong>{label}</strong>
              <span>L {level}</span>
              <span>W {width}</span>
              {i < 9 && <Shortcut>{i + 1}</Shortcut>}
            </Button>
          ))}
        </div>
      )}
      <div
        className={styles.fields}
        onKeyDown={ev => {
          if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) {
            ev.preventDefault();
            hide();
          }
        }}
      >
        <label>
          Level
          <Input
            type="number"
            step="any"
            autoFocus
            value={draft.level}
            onFocus={ev => ev.target.select()}
            onChange={ev => change({ ...draft, level: ev.target.value })}
          />
        </label>
        <label>
          Width
          <Input
            type="number"
            step="any"
            min={0}
            value={draft.width}
            onFocus={ev => ev.target.select()}
            aria-invalid={Number(draft.width) <= 0}
            onChange={ev => change({ ...draft, width: ev.target.value })}
          />
        </label>
      </div>
      <label className={styles.target}>
        Target
        <select
          value={scope}
          onChange={ev => {
            const next = ev.target.value as WindowScope;
            onScopeChange(next);
            if (lastValid) onApply(lastValid, next, true);
          }}
        >
          {targets.map(([key, caption]) => (
            <option key={key} value={key}>
              {caption}
            </option>
          ))}
        </select>
      </label>
    </PopoverPanel>
  );
};

export default ViewWindowEditor;
