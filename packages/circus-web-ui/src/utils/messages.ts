import { atom, getDefaultStore } from 'jotai';
import type { ReactNode } from 'react';

export interface MessageBox {
  id: string;
  message: ReactNode;
  tag: string | null;
  style: string;
  /** Whether the box is closed when the page changes */
  dismissOnPageChange: boolean;
}

/** The message boxes shown above the page */
export const messagesAtom = atom<MessageBox[]>([]);

export interface ShowMessageOptions {
  /** An existing box with the same tag is replaced */
  tag?: string;
  /** Defaults to true */
  dismissOnPageChange?: boolean;
  /** Dismissed after 5 seconds */
  short?: boolean;
}

/** Shows a message box; usable outside React */
export const showMessage = (
  message: ReactNode,
  style: string = 'info',
  options: ShowMessageOptions = {}
) => {
  const { tag, dismissOnPageChange = true, short } = options;
  const id = Math.random().toString();
  getDefaultStore().set(messagesAtom, prev => [
    ...(typeof tag === 'string' ? prev.filter(box => box.tag !== tag) : prev),
    { id, message, tag: tag ?? null, style, dismissOnPageChange }
  ]);
  if (short) setTimeout(() => dismissMessage(id), 5000);
};

export const dismissMessage = (id: string) =>
  getDefaultStore().set(messagesAtom, prev =>
    prev.filter(box => box.id !== id)
  );

export const dismissMessagesOnPageChange = () =>
  getDefaultStore().set(messagesAtom, prev =>
    prev.filter(box => !box.dismissOnPageChange)
  );
