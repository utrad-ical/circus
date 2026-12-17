import { ActionPopover, ConfirmPanel } from '#components/ActionPopover.tsx';
import { MyListEditor, type ListSettings } from '#components/MyListEditor.tsx';
import Button from '#components/Button.tsx';
import { MyListFolder } from '#components/MyListIndicator.tsx';
import React, { type FC } from 'react';
import { Link } from '@tanstack/react-router';
import type { MyList } from '@utrad-ical/circus-api-schema';
import styles from './MyListArray.module.css';

const MyListArray: FC<{
  value: (MyList & { owner?: string })[];
  toUrl: (myListId: string) => string;
  onShareClick?: (list: MyList) => void;
  onEdit?: (list: MyList, settings: ListSettings) => void;
  onDelete?: (list: MyList) => void;
}> = props => {
  const { value, toUrl, onEdit, onDelete, onShareClick } = props;

  return (
    <ul className={styles.root}>
      {value.map(list => (
        <li key={list.myListId}>
          <Link to={toUrl(list.myListId)}>
            <span className={styles.folder}>
              <MyListFolder indicator={list.indicator} />
            </span>
            <span className={styles.name}>{list.name}</span>
            <small>
              {list.owner ??
                (list.public
                  ? 'Public link'
                  : list.editors.length
                    ? 'Shared'
                    : 'Private')}
            </small>
          </Link>
          {!list.owner && (
            <div className={styles.menu}>
              <ActionPopover
                size="xsmall"
                variant="primary"
                title="Edit"
                popupLabel="Edit list"
              >
                <MyListEditor
                  list={list}
                  onSave={settings => onEdit?.(list, settings)}
                />
              </ActionPopover>
              <Button
                size="xsmall"
                icon="circus-share"
                onClick={() => onShareClick?.(list)}
              >
                Share
              </Button>
              <ActionPopover
                size="xsmall"
                variant="danger"
                title="Delete"
                popupLabel="Delete list"
              >
                <ConfirmPanel
                  heading="Delete list?"
                  submitLabel="Delete"
                  onSubmit={() => onDelete?.(list)}
                >
                  Delete <strong>{list.name}</strong>? This cannot be undone.
                  The items in the list will be kept.
                </ConfirmPanel>
              </ActionPopover>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

export default MyListArray;
