import React, { type FC } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  MyListCreate,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import { api } from '#utils/api.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import { patchMyListItems } from '#utils/myListItems.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { myListMembershipsQuery } from '../queries.ts';
import { prompt } from './dialogs.tsx';
import DropdownButton from './DropdownButton.tsx';
import Icon from './Icon.tsx';
import MenuItem from './MenuItem.tsx';
import Tooltip from './Tooltip.tsx';
import styles from './MyListStar.module.css';

type Change = { myListId: string; checked: boolean } | { name: string };

const MyListStar: FC<{
  resourceType: MyListResourceType;
  resourceId: string;
}> = props => {
  const { resourceType, resourceId } = props;
  const lists = useLoginUser().myLists.filter(
    l => l.resourceType === resourceType
  );
  const loginManager = useLoginManager();
  const client = useQueryClient();
  const memberships = useQuery(
    myListMembershipsQuery(resourceType, resourceId)
  );
  const count = memberships.data?.length ?? 0;
  const label = count
    ? `Saved to ${count} ${count === 1 ? 'list' : 'lists'}`
    : 'Add to My List';

  const { mutate, isPending } = useMutation({
    mutationFn: async (change: Change) => {
      let myListId: string;
      if ('name' in change) {
        const created = await api<{ myListId: string }, MyListCreate>(
          'mylists',
          {
            method: 'post',
            data: { name: change.name, resourceType, public: false }
          }
        );
        myListId = created.myListId;
        await loginManager.refreshUserInfo(true);
      } else {
        myListId = change.myListId;
      }
      await patchMyListItems(client, myListId, {
        operation: 'checked' in change && change.checked ? 'remove' : 'add',
        resourceIds: [resourceId]
      });
    }
  });

  const createList = async () => {
    const name = await prompt('List name', '', {
      title: 'Create new list',
      icon: 'material-folder_open',
      validator: value => {
        if (!value.trim()) return 'Enter a list name.';
        if (value.trim().length > 64) return 'Use at most 64 characters.';
      },
      note: () => 'This item will be added to the new private list.'
    });
    if (name) mutate({ name: name.trim() });
  };

  return (
    <Tooltip content={label} delay={200}>
      <DropdownButton
        title={
          <Icon
            icon="material-star-fill"
            size="lg"
            className={count ? styles.saved : undefined}
          />
        }
        variant="link"
        noCaret
        aria-label={label}
        className={styles.star}
        disabled={memberships.isPending}
      >
        <MenuItem header>My Lists</MenuItem>
        {memberships.isError ? (
          <MenuItem keepOpen onSelect={() => memberships.refetch()}>
            Retry loading lists
          </MenuItem>
        ) : (
          lists.map(({ myListId, name }) => {
            const checked = memberships.data?.includes(myListId) ?? false;
            return (
              <MenuItem
                key={myListId}
                type="checkbox"
                checked={checked}
                disabled={isPending}
                onSelect={() => mutate({ myListId, checked })}
              >
                {name}
              </MenuItem>
            );
          })
        )}
        {lists.length > 0 && <MenuItem divider />}
        <MenuItem disabled={isPending} onSelect={createList}>
          <Icon icon="material-add" /> Create new list
        </MenuItem>
      </DropdownButton>
    </Tooltip>
  );
};

export default MyListStar;
