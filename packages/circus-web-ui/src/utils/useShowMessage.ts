import { useAppDispatch } from '#store/index.ts';
import type React from 'react';
import { showMessage } from '#store/messages.ts';

interface Options {
  /**
   * An existing box with the same tag, if any, will be
   * automatically dismissed before showing this box.
   */
  tag?: string;
  /** Defaults to true */
  dismissOnPageChange?: boolean;
  short?: boolean;
}

const useShowMessage = () => {
  const dispatch = useAppDispatch();
  /**
   * Adds/hides message boxes.
   * By default, message boxes are closed when the page changes.
   * 'Short' messages are automatically dismissed after 5 seconds.
   */
  const show = (
    message: React.ReactChild,
    style?: string,
    options: Options = {}
  ) => {
    dispatch(showMessage(message, style, options));
  };
  return show;
};

export default useShowMessage;
