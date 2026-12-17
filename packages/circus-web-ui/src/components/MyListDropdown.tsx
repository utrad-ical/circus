import type {
  MyListItemsPatch,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import { BulkEditMenu, BulkEditRow } from './BulkEditMenu.tsx';
import { useQueryClient } from '@tanstack/react-query';
import React from 'react';
import { showMessage } from '#utils/messages.ts';
import { patchMyListItems, updateMembership } from '#utils/myListItems.ts';
import { type ListState, useSelection } from '#utils/searchList.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import MenuItem from './MenuItem.tsx';
import { MyListIndicator } from './MyListIndicator.tsx';

const MyListDropdown: React.FC<{
  resourceType: MyListResourceType;
  /** The list the items are selected in */
  list: Pick<ListState<unknown>, 'listName' | 'endPoint'>;
}> = props => {
  const { resourceType, list } = props;

  const user = useLoginUser()!;
  const queryClient = useQueryClient();
  const {
    selected: resourceIds,
    selectedItems,
    deselect,
    changeItems
  } = useSelection<{ myListIds: string[] }>(list.listName);
  const counts = new Map<string, number>();
  for (const item of selectedItems) {
    for (const id of item.myListIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const handleAddRemove = async (
    operation: MyListItemsPatch['operation'],
    myListId: string
  ) => {
    const { changedCount } = await patchMyListItems(
      queryClient,
      resourceType,
      myListId,
      {
        operation,
        resourceIds
      }
    );
    const message = `${changedCount}${
      changedCount === 1 ? ' item was' : ' items were'
    } ${operation === 'add' ? 'added to the list.' : 'removed from the list.'}`;
    showMessage(message, 'info', { short: true });
    const listEnd = `/list/${myListId}`;
    // Removed from the list shown, they are no longer there to select
    if (operation === 'remove' && list.endPoint.endsWith(listEnd)) {
      deselect(resourceIds);
    } else {
      // Selected items on other pages aren't refreshed by the visible results.
      const changed = new Set(resourceIds);
      changeItems((item, id) =>
        changed.has(id) ? updateMembership(item, myListId, operation) : item
      );
    }
  };

  const myLists = user.myLists.filter(
    list => list.resourceType === resourceType
  );

  return (
    <BulkEditMenu
      id="series-mylist-dropdown"
      label="My Lists"
      icon="material-folder_open"
      count={resourceIds.length}
    >
      {myLists.map(({ myListId, indicator, name }) => (
        <BulkEditRow
          key={myListId}
          disableAdd={counts.get(myListId) === resourceIds.length}
          disableRemove={!counts.has(myListId)}
          addLabel={`Add to ${name}`}
          removeLabel={`Remove from ${name}`}
          onChange={operation => handleAddRemove(operation, myListId)}
        >
          <MyListIndicator indicator={indicator} />
          <span>{name}</span>
        </BulkEditRow>
      ))}
      {myLists.length === 0 && <MenuItem disabled>No lists yet</MenuItem>}
    </BulkEditMenu>
  );
};

export default MyListDropdown;
