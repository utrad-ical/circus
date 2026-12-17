import type {
  MyList,
  MyListCreate,
  MyListPatch,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import { ActionPopover } from '#components/ActionPopover.tsx';
import { MyListEditor, type ListSettings } from '#components/MyListEditor.tsx';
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

  const handleCreateNew = async (settings: ListSettings) => {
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

  const handleEdit = async (list: MyList, settings: ListSettings) => {
    if (settings.name === list.name && settings.indicator === list.indicator)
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

  const handleDelete = async (list: MyList) => {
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
        onEdit={handleEdit}
        onDelete={handleDelete}
      />
      {lists.length === 0 && (
        <Alert variant="info">You haven’t created a list here yet.</Alert>
      )}
      <ActionPopover
        variant="primary"
        title={
          <>
            <Icon icon="material-add" /> Create new my list
          </>
        }
        popupLabel="Create new list"
      >
        <MyListEditor onSave={handleCreateNew} />
      </ActionPopover>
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
