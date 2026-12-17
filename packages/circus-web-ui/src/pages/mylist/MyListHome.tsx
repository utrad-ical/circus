import type {
  MyList,
  MyListCreate,
  MyListPatch,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import { editMyList } from '#components/MyListEditor.tsx';
import { confirm } from '#components/dialogs.tsx';
import Icon from '#components/Icon.tsx';
import MyListArray from './MyListArray.tsx';
import React, { type FC } from 'react';
import { useNavigate } from '@tanstack/react-router';
import Tabs, { Tab } from '#components/Tabs.tsx';
import { shareMyList } from './ShareMyList.tsx';
import { showMessage } from '#utils/messages.ts';
import { api } from '#utils/api.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import useLoginUser from '#utils/useLoginUser.ts';

const MyListHome: FC<{
  shared: boolean;
  title: string;
  resourceType: MyListResourceType;
  toUrl: (myListId: string) => string;
}> = props => {
  const { title, resourceType, toUrl, shared } = props;
  const navigate = useNavigate();
  const user = useLoginUser();
  const loginmanager = useLoginManager();

  const lists = user.myLists.filter(list => list.resourceType === resourceType);

  const sharedLists = user.sharedMyLists.filter(
    entry => entry.sharedMyList.resourceType === resourceType
  );

  const handleShare = async (list: MyList) => {
    if (await shareMyList(list, toUrl(list.myListId))) {
      await loginmanager.refreshUserInfo(true);
      showMessage('Sharing settings saved.', 'success', { short: true });
    }
  };

  const handleCreateNew = async () => {
    const settings = await editMyList();
    if (!settings) return;
    await api<unknown, MyListCreate>('/mylists', {
      method: 'post',
      data: { ...settings, resourceType, public: false }
    });
    showMessage(
      <>
        Created <b>{settings.name}</b>.
      </>,
      'success',
      { short: true }
    );
    loginmanager.refreshUserInfo(true);
  };

  const handleEdit = async (myListId: string) => {
    const list = lists.find(list => myListId === list.myListId)!;
    const settings = await editMyList(list);
    if (
      !settings ||
      (settings.name === list.name && settings.indicator === list.indicator)
    )
      return;
    await api<unknown, MyListPatch>(`/mylists/${list.myListId}`, {
      method: 'patch',
      data: settings
    });
    showMessage(
      <>
        Updated <b>{settings.name}</b>.
      </>,
      'success',
      { short: true, tag: 'mylist-edit' }
    );
    loginmanager.refreshUserInfo(true);
  };

  const handleDelete = async (myListId: string) => {
    const list = lists.find(list => myListId === list.myListId)!;
    const ans = await confirm(
      <>
        Delete <b>{list.name}</b>? This cannot be undone.
      </>
    );
    if (!ans) return;
    await api(`/mylists/${list.myListId}`, { method: 'delete' });
    showMessage(
      <>
        Deleted <b>{list.name}</b>.
      </>,
      'warning',
      { short: true }
    );
    loginmanager.refreshUserInfo(true);
  };

  const ownedLists = (
    <>
      <MyListArray
        value={lists}
        toUrl={toUrl}
        onShareClick={handleShare}
        onEditClick={handleEdit}
        onDeleteClick={handleDelete}
      />
      {lists.length === 0 && (
        <Alert variant="info">You haven’t created a list here yet.</Alert>
      )}
      <Button variant="primary" icon="material-add" onClick={handleCreateNew}>
        Create new my list
      </Button>
    </>
  );

  return (
    <div>
      <h1>
        <Icon icon="material-folder_open" /> {title}
      </h1>
      {shared || sharedLists.length > 0 ? (
        <Tabs
          activeKey={shared ? 'shared' : 'mine'}
          onSelect={key =>
            navigate({ to: toUrl(key === 'shared' ? 'shared' : '') })
          }
        >
          <Tab
            eventKey="mine"
            title={
              <>
                <Icon icon="material-person" /> Mine ({lists.length})
              </>
            }
          >
            {ownedLists}
          </Tab>
          <Tab
            eventKey="shared"
            title={
              <>
                <Icon icon="material-groups" /> Shared ({sharedLists.length})
              </>
            }
          >
            {sharedLists.length === 0 && (
              <Alert>No lists shared with you.</Alert>
            )}
            <MyListArray
              value={sharedLists.map(({ owner, sharedMyList }) => ({
                ...sharedMyList,
                owner
              }))}
              toUrl={toUrl}
            />
          </Tab>
        </Tabs>
      ) : (
        ownedLists
      )}
    </div>
  );
};

export default MyListHome;
