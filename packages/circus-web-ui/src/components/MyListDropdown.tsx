import type {
  MyListItemsPatch,
  MyListItemsPatched,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import Button from '#components/Button.tsx';
import { useQueryClient } from '@tanstack/react-query';
import React from 'react';
import { useAppDispatch } from '#store/index.ts';
import { showMessage } from '#store/messages.ts';
import { api } from '#utils/api.ts';
import { type ListState, useSelection } from '#utils/searchList.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import DropdownButton from './DropdownButton.tsx';
import Icon from './Icon.tsx';
import MenuItem from './MenuItem.tsx';

const MyListDropdown: React.FC<{
  resourceType: MyListResourceType;
  resourceIds: string[];
  /** The list the items are selected in */
  list: Pick<ListState<unknown>, 'listName' | 'endPoint'>;
}> = props => {
  const { resourceType, resourceIds, list } = props;

  const user = useLoginUser()!;
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { deselect } = useSelection(list.listName);

  const handleAddRemove = async (
    operation: MyListItemsPatch['operation'],
    myListId: string
  ) => {
    const res = await api<MyListItemsPatched, MyListItemsPatch>(
      `mylists/${myListId}/items`,
      {
        method: 'patch',
        data: { operation, resourceIds }
      }
    );
    const changedCount = res.changedCount;
    const message = `${changedCount}${
      changedCount === 1 ? ' item was' : ' items were'
    } ${operation === 'add' ? 'added to the list.' : 'removed from the list.'}`;
    dispatch(showMessage(message, 'info', { short: true }));
    const listEnd = `/list/${myListId}`;
    // Removed from the list shown, they are no longer there to select
    if (operation === 'remove' && list.endPoint.endsWith(listEnd))
      deselect(resourceIds);
    await queryClient.invalidateQueries({
      predicate: query => {
        const [endPoint] = query.queryKey;
        return typeof endPoint === 'string' && endPoint.endsWith(listEnd);
      }
    });
  };

  const myLists = user.myLists.filter(
    list => list.resourceType === resourceType
  );

  return (
    <DropdownButton
      id="series-mylist-dropdown"
      size="small"
      title={<Icon icon="material-folder_open" />}
    >
      {myLists.length > 0 &&
        myLists.map(list => (
          <MenuItem key={list.myListId}>
            <Button
              size="xsmall"
              icon="material-add"
              onClick={() => handleAddRemove('add', list.myListId)}
            />
            &thinsp;
            <Button
              size="xsmall"
              icon="material-close"
              onClick={() => handleAddRemove('remove', list.myListId)}
            />
            &nbsp;
            {list.name}
          </MenuItem>
        ))}
      {myLists.length === 0 && (
        <MenuItem disabled>(You have no my list)</MenuItem>
      )}
    </DropdownButton>
  );
};

export default MyListDropdown;
