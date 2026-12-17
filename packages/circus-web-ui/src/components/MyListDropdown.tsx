import type {
  MyListItemsPatch,
  MyListResourceType
} from '@utrad-ical/circus-api-schema';
import Button from '#components/Button.tsx';
import { useQueryClient } from '@tanstack/react-query';
import React, { useContext } from 'react';
import { showMessage } from '#utils/messages.ts';
import { patchMyListItems } from '#utils/myListItems.ts';
import { type ListState, useSelection } from '#utils/searchList.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import DropdownButton from './DropdownButton.tsx';
import Icon from './Icon.tsx';
import MenuItem from './MenuItem.tsx';
import { PopoverContext } from './PopoverButton.tsx';
import styles from './MyListDropdown.module.css';
import { MyListIndicator } from './MyListIndicator.tsx';

const ListActions = (props: {
  name: string;
  onChange: (operation: MyListItemsPatch['operation']) => void;
}) => {
  const { name, onChange } = props;
  const { hide } = useContext(PopoverContext);
  return (
    <span className={styles.actions}>
      {(['add', 'remove'] as const).map(operation => {
        const label =
          operation === 'add' ? `Add to ${name}` : `Remove from ${name}`;
        return (
          <Button
            key={operation}
            role="menuitem"
            tabIndex={-1}
            aria-label={label}
            title={label}
            size="small"
            icon={operation === 'add' ? 'material-add' : 'material-remove'}
            onClick={() => {
              hide();
              onChange(operation);
            }}
          />
        );
      })}
    </span>
  );
};

const MyListDropdown: React.FC<{
  resourceType: MyListResourceType;
  resourceIds: string[];
  /** The list the items are selected in */
  list: Pick<ListState<unknown>, 'listName' | 'endPoint'>;
}> = props => {
  const { resourceType, resourceIds, list } = props;

  const user = useLoginUser()!;
  const queryClient = useQueryClient();
  const { deselect } = useSelection(list.listName);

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
    if (operation === 'remove' && list.endPoint.endsWith(listEnd))
      deselect(resourceIds);
  };

  const myLists = user.myLists.filter(
    list => list.resourceType === resourceType
  );

  return (
    <DropdownButton
      id="series-mylist-dropdown"
      aria-label="My Lists"
      className={styles.trigger}
      size="small"
      title={<Icon icon="material-folder_open" />}
    >
      <MenuItem header>My Lists · {resourceIds.length} selected</MenuItem>
      {myLists.map(({ myListId, indicator, name }) => (
        <li key={myListId} className={styles.row} role="none">
          <MyListIndicator indicator={indicator} />
          <span>{name}</span>
          <ListActions
            name={name}
            onChange={operation => handleAddRemove(operation, myListId)}
          />
        </li>
      ))}
      {myLists.length === 0 && <MenuItem disabled>No lists yet</MenuItem>}
    </DropdownButton>
  );
};

export default MyListDropdown;
