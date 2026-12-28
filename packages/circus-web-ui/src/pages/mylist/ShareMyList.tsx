import type { MyList, MyListPatch } from '@utrad-ical/circus-api-schema';
import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import Button from '#components/Button.tsx';
import { useCopyToClipboard } from '#components/CopyToClipboardButton.tsx';
import { DialogBody, DialogFooter, DialogHeader } from '#components/Dialog.tsx';
import { modal, type DialogContent } from '#components/dialogs.tsx';
import Icon from '#components/Icon.tsx';
import Input from '#components/Input.tsx';
import Alert from '#components/Alert.tsx';
import { api } from '#utils/api.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './ShareMyList.module.css';

export const shareMyList = (list: MyList, path: string) => {
  const Share: DialogContent<boolean> = ({ onResolve }) => {
    const { sharingGroups = [], userEmail, globalPrivileges } = useLoginUser();
    const canPublish = globalPrivileges.includes('publishMyList');
    const [isPublic, setPublic] = useState(list.public);
    const [editors, setEditors] = useState(list.editors);
    const [email, setEmail] = useState('');
    const { copy, copied, icon } = useCopyToClipboard(
      new URL(path, location.origin).href
    );
    const address = email.trim();
    const duplicate =
      address === userEmail ||
      editors.some(e => e.type === 'user' && e.userEmail === address);
    const withAddress = (): MyList['editors'] =>
      address ? [...editors, { type: 'user', userEmail: address }] : editors;
    const addUser = () => {
      if (!address || duplicate) return;
      setEditors(withAddress());
      setEmail('');
    };
    const save = useMutation({
      mutationFn: () =>
        api<unknown, MyListPatch>(`mylists/${list.myListId}`, {
          method: 'patch',
          data: { public: isPublic, editors: withAddress() },
          handleErrors: true
        }),
      onSuccess: () => onResolve(true)
    });
    return (
      <>
        <DialogHeader>
          <span className={styles.name}>Share “{list.name}”</span>
        </DialogHeader>
        <DialogBody>
          <div className={styles.sharing}>
            <strong>Editors</strong>
            <small>Editors can add and remove items they can view.</small>
            <div className={styles.row}>
              <Input
                data-autofocus
                aria-label="User email"
                placeholder="User email"
                value={email}
                onChange={ev => setEmail(ev.target.value)}
                onKeyDown={ev => {
                  if (ev.key !== 'Enter' || ev.nativeEvent.isComposing) return;
                  ev.preventDefault();
                  addUser();
                }}
              />
              <Button disabled={!address || duplicate} onClick={addUser}>
                Add
              </Button>
            </div>
            {duplicate && <small>This user already has access.</small>}
            {sharingGroups.length > 0 && (
              <select
                aria-label="Add group"
                value=""
                onChange={ev =>
                  setEditors([
                    ...editors,
                    { type: 'group', groupId: Number(ev.target.value) }
                  ])
                }
              >
                <option disabled value="">
                  Add a group…
                </option>
                {sharingGroups.map(({ groupId, groupName }) => (
                  <option
                    key={groupId}
                    value={groupId}
                    disabled={editors.some(
                      e => e.type === 'group' && e.groupId === groupId
                    )}
                  >
                    {groupName}
                  </option>
                ))}
              </select>
            )}
            {editors.length > 0 && (
              <ul>
                {editors.map((editor, i) => {
                  const name =
                    editor.type === 'user'
                      ? editor.userEmail
                      : (sharingGroups.find(g => g.groupId === editor.groupId)
                          ?.groupName ?? `Group #${editor.groupId}`);
                  return (
                    <li key={i} className={styles.row}>
                      <Icon
                        icon={
                          editor.type === 'user'
                            ? 'material-person'
                            : 'material-groups'
                        }
                      />
                      <span>{name}</span>
                      <Button
                        variant="link"
                        size="small"
                        icon="material-close"
                        aria-label={`Remove ${name}`}
                        onClick={() =>
                          setEditors(editors.filter(e => e !== editor))
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            <label>
              <input
                type="checkbox"
                checked={isPublic}
                disabled={!list.public && !canPublish}
                onChange={ev => setPublic(ev.target.checked)}
              />{' '}
              Public link
            </label>
            <small>
              {isPublic
                ? 'Anyone signed in with the link can view the list.'
                : 'Only you and the editors can open this link.'}{' '}
              Sharing exposes item IDs. Access to individual items stays the
              same.
            </small>
            {save.isError && (
              <Alert variant="danger">
                {save.error instanceof ApiHttpError &&
                save.error.response.status === 400
                  ? 'Check the email addresses and groups. All editors must exist.'
                  : 'Could not save sharing settings.'}
              </Alert>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button className={styles.copy} icon={icon} onClick={copy}>
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button
            variant="primary"
            disabled={save.isPending || duplicate}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
          <Button variant="link" onClick={() => onResolve(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </>
    );
  };
  return modal(Share);
};
