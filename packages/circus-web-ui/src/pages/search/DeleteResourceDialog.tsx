import React, { type ReactNode, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import Dialog, {
  DialogBody,
  DialogFooter,
  DialogHeader
} from '#components/Dialog.tsx';
import Icon from '#components/Icon.tsx';
import { api } from '#utils/api.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import { showMessage } from '#utils/messages.ts';
import { invalidateLists, useSelection } from '#utils/searchList.ts';
import { searchPages } from '#utils/searchPresets.ts';
import styles from './SearchResults.module.css';

const DeleteResourceDialog = (props: {
  resource: 'case' | 'series';
  id: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const { resource, id, onClose, children } = props;
  const isSeries = resource === 'series';
  const name = isSeries ? 'Series' : 'Case';
  const { endPoint } = searchPages[resource];
  const loginManager = useLoginManager();
  const [force, setForce] = useState(false);
  const queryClient = useQueryClient();
  const search = useSelection(resource);
  const myList = useSelection(isSeries ? 'mySeriesList' : 'myCaseList');
  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: () =>
      api(`${endPoint}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        params: force ? { force: 1 } : undefined,
        handleErrors: true
      }),
    onSuccess: () => {
      search.deselect([id]);
      myList.deselect([id]);
      invalidateLists(queryClient, endPoint);
      if (isSeries) loginManager.refreshUserInfo(true);
      if (force) invalidateLists(queryClient, 'mylists');
      showMessage(`${name} deleted.`, 'warning', { short: true });
      onClose();
    }
  });
  const detail =
    error instanceof ApiHttpError && [400, 409].includes(error.response.status)
      ? (error.response.data as { error?: string })?.error
      : undefined;
  const message = detail || (error && apiErrorMessage(error));
  return (
    <Dialog open onClose={onClose} dismissable={!isPending}>
      <DialogHeader>
        <Icon icon="material-delete" /> Delete {name}
      </DialogHeader>
      <DialogBody>
        {children}
        <label>
          <input
            type="checkbox"
            checked={force}
            disabled={isPending}
            onChange={event => {
              setForce(event.target.checked);
              reset();
            }}
          />{' '}
          Force deletion and remove this {resource} from all users&apos; My
          Lists
        </label>
        {message && (
          <Alert variant="danger" className={styles.notice}>
            {error instanceof ApiHttpError && error.code === 'IN_MY_LIST'
              ? `This ${resource} is in a My List. To delete it, check the box above and try again.`
              : message}
          </Alert>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="link" disabled={isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" disabled={isPending} onClick={() => mutate()}>
          Delete
        </Button>
      </DialogFooter>
    </Dialog>
  );
};

export default DeleteResourceDialog;
