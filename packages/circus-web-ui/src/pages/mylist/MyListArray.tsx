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
  onEditClick?: (myListId: string) => void;
  onDeleteClick?: (myListId: string) => void;
}> = props => {
  const { value, toUrl, onEditClick, onDeleteClick, onShareClick } = props;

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
              <Button
                size="xsmall"
                variant="primary"
                onClick={() => onEditClick?.(list.myListId)}
              >
                Edit
              </Button>
              <Button
                size="xsmall"
                icon="circus-share"
                onClick={() => onShareClick?.(list)}
              >
                Share
              </Button>
              <Button
                size="xsmall"
                variant="danger"
                onClick={() => onDeleteClick?.(list.myListId)}
              >
                Delete
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};

export default MyListArray;
