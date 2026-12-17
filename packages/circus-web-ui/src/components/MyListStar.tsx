import React, { createContext, useContext, useState } from 'react';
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
import { MyListEditor, type ListSettings } from './MyListEditor.tsx';
import { MyListIndicator, indicatorNames } from './MyListIndicator.tsx';
import DropdownButton from './DropdownButton.tsx';
import Icon from './Icon.tsx';
import MenuItem from './MenuItem.tsx';
import Tooltip from './Tooltip.tsx';
import styles from './MyListStar.module.css';

type Toggle = { myListId: string; checked: boolean; shared?: boolean };
type Change = Toggle | ListSettings;
type Resource = { resourceType: MyListResourceType; resourceId: string };

export const CurrentMyList = createContext<{
  myListId: string;
  deselect: (ids: string[]) => void;
} | null>(null);

const SharedLists = (
  props: Resource & {
    pending: boolean;
    onToggle: (toggle: Toggle) => void;
  }
) => {
  const { resourceType, resourceId, pending, onToggle } = props;
  const [expanded, setExpanded] = useState(false);
  const lists = useLoginUser().sharedMyLists.filter(
    l => l.sharedMyList.resourceType === resourceType
  );
  const memberships = useQuery({
    ...myListMembershipsQuery(resourceType, resourceId, 'shared'),
    enabled: expanded
  });
  if (!lists.length) return null;
  return (
    <>
      <MenuItem divider />
      <MenuItem
        keepOpen
        expanded={expanded}
        onSelect={() => setExpanded(!expanded)}
      >
        <Icon
          icon={
            expanded ? 'material-arrow_drop_up' : 'material-arrow_drop_down'
          }
        />
        Shared ({lists.length})
      </MenuItem>
      {expanded &&
        (memberships.isError ? (
          <MenuItem keepOpen onSelect={() => memberships.refetch()}>
            Retry loading lists
          </MenuItem>
        ) : memberships.isPending ? (
          <MenuItem disabled>Loading…</MenuItem>
        ) : (
          lists.map(
            ({ owner, sharedMyList: { myListId, name, indicator } }) => {
              const checked = memberships.data.includes(myListId);
              return (
                <MenuItem
                  key={myListId}
                  type="checkbox"
                  checked={checked}
                  disabled={pending}
                  onSelect={() => onToggle({ myListId, checked, shared: true })}
                >
                  <MyListIndicator indicator={indicator} />
                  <span>
                    {name}
                    <small className={styles.owner}>{owner}</small>
                  </span>
                </MenuItem>
              );
            }
          )
        ))}
    </>
  );
};

const MyListMenu = (
  props: Resource & {
    myListIds: string[];
    pending?: boolean;
    retry?: () => void;
    compact?: boolean;
  }
) => {
  const { resourceType, resourceId, myListIds, pending, retry, compact } =
    props;
  const lists = useLoginUser().myLists.filter(
    l => l.resourceType === resourceType
  );
  const current = useContext(CurrentMyList);
  const loginManager = useLoginManager();
  const client = useQueryClient();
  // Owned lists arrive in descending indicator priority.
  const saved = lists.filter(l => myListIds.includes(l.myListId));
  const indicator = saved[0]?.indicator;
  const label = indicator
    ? `Saved to ${saved.length} ${saved.length === 1 ? 'list' : 'lists'} (${indicatorNames[indicator]})`
    : 'Add to My List';

  const { mutate, isPending } = useMutation({
    mutationFn: async (change: Change) => {
      let myListId: string;
      if ('name' in change) {
        const created = await api<{ myListId: string }, MyListCreate>(
          'mylists',
          {
            method: 'post',
            data: { ...change, resourceType, public: false }
          }
        );
        myListId = created.myListId;
        await loginManager.refreshUserInfo(true);
      } else {
        myListId = change.myListId;
      }
      const remove = 'checked' in change && change.checked;
      await patchMyListItems(
        client,
        resourceType,
        myListId,
        {
          operation: remove ? 'remove' : 'add',
          resourceIds: [resourceId]
        },
        'shared' in change && change.shared ? 'shared' : 'owned'
      );
      if (remove && current?.myListId === myListId)
        current.deselect([resourceId]);
    }
  });

  const [creating, setCreating] = useState(false);
  return (
    <Tooltip content={label} delay={200}>
      <DropdownButton
        title={<MyListIndicator indicator={indicator} />}
        variant="link"
        noCaret
        lazy
        align={compact ? 'end' : 'start'}
        aria-label={label}
        className={compact ? styles.compact : styles.star}
        disabled={pending}
        editor={creating && <MyListEditor onSave={mutate} />}
        popupLabel={creating ? 'Create new list' : undefined}
        onClose={() => setCreating(false)}
      >
        <MenuItem header>My Lists</MenuItem>
        {retry ? (
          <MenuItem keepOpen onSelect={retry}>
            Retry loading lists
          </MenuItem>
        ) : (
          lists.map(({ myListId, name, indicator }) => {
            const checked = myListIds.includes(myListId);
            return (
              <MenuItem
                key={myListId}
                type="checkbox"
                checked={checked}
                disabled={isPending}
                onSelect={() => mutate({ myListId, checked })}
              >
                <MyListIndicator indicator={indicator} /> {name}
              </MenuItem>
            );
          })
        )}
        {lists.length > 0 && <MenuItem divider />}
        <MenuItem
          disabled={isPending}
          keepOpen
          onSelect={() => setCreating(true)}
        >
          <Icon icon="material-add" /> Create new list
        </MenuItem>
        <SharedLists
          resourceType={resourceType}
          resourceId={resourceId}
          pending={isPending}
          onToggle={mutate}
        />
      </DropdownButton>
    </Tooltip>
  );
};

export const MyListRowButton = (props: Resource & { myListIds: string[] }) => (
  <MyListMenu {...props} compact />
);

const MyListStar = (props: Resource) => {
  const { resourceType, resourceId } = props;
  const memberships = useQuery(
    myListMembershipsQuery(resourceType, resourceId)
  );
  return (
    <MyListMenu
      {...props}
      myListIds={memberships.data ?? []}
      pending={memberships.isPending}
      retry={memberships.isError ? () => memberships.refetch() : undefined}
    />
  );
};

export default MyListStar;
