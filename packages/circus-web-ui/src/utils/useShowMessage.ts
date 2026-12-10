import { showMessage } from './messages.ts';

/**
 * Returns the function that shows a message box.
 * By default, message boxes are closed when the page changes.
 */
const useShowMessage = () => showMessage;

export default useShowMessage;
