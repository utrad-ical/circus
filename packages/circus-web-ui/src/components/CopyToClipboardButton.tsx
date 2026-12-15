import Button, { type ButtonSize } from '#components/Button.tsx';
import u from '#components/utilities.module.css';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import React, { type FC, useEffect, useState } from 'react';
import { showMessage } from '#utils/messages.ts';

const copyCountAtom = atom(0);

// Keep one live region mounted and replace its content on each success.
export const CopyStatus = () => {
  const count = useAtomValue(copyCountAtom);
  return (
    <span role="status" className={u.visuallyHidden}>
      {count > 0 && <span key={count}>Copied to clipboard.</span>}
    </span>
  );
};

/**
 * Copies the text using a temporary textarea and `execCommand('copy')`.
 * Deprecated, but this is the only way available in non-secure contexts
 * (plain HTTP), where `navigator.clipboard` is not provided.
 */
const copyWithExecCommand = (text: string): boolean => {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  // Keeps the page from scrolling to the textarea
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.opacity = '0';
  const previousFocus = document.activeElement as HTMLElement | null;
  // Moving focus outside a popover would dismiss it before the next copy.
  const container = previousFocus?.closest('[popover]') ?? document.body;
  container.appendChild(textarea);
  try {
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus?.();
  }
};

const copyText = async (text: string): Promise<boolean> => {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Falls back below
    }
  }
  return copyWithExecCommand(text);
};

export const useCopyToClipboard = (text: string) => {
  const [copies, setCopies] = useState(0);
  const announceCopy = useSetAtom(copyCountAtom);
  useEffect(() => {
    if (!copies) return;
    const timer = window.setTimeout(() => setCopies(0), 1500);
    return () => window.clearTimeout(timer);
  }, [copies]);
  const copy = async () => {
    if (await copyText(text)) {
      setCopies(n => n + 1);
      announceCopy(n => n + 1);
    } else {
      setCopies(0);
      showMessage('Failed to copy.', 'danger');
    }
  };
  return {
    copy,
    copied: copies > 0,
    icon: copies ? 'material-check' : 'material-content_copy'
  };
};

const CopyToClipboardButton: FC<{
  string: string;
  size?: ButtonSize;
}> = props => {
  const { string, size } = props;
  const { copy, copied, icon } = useCopyToClipboard(string);

  return (
    <Button
      title={copied ? 'Copied' : 'Copy to clipboard'}
      icon={icon}
      size={size}
      variant="link"
      onClick={copy}
    />
  );
};

export default CopyToClipboardButton;
