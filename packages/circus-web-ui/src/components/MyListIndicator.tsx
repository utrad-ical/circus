import React from 'react';
import type { MyList } from '@utrad-ical/circus-api-schema';
import Icon from './Icon.tsx';
import styles from './MyListIndicator.module.css';

type Indicator = MyList['indicator'];

export const indicatorNames = {
  star: 'Star',
  question: 'Question mark',
  exclamation: 'Exclamation mark',
  doubleExclamation: 'Double exclamation mark',
  cross: 'Cross'
};

const marks = {
  question: 'M8.4 9a3.6 3.4 0 1 1 5.6 2.8Q12 13 12 14.1M12 17.5v.1',
  exclamation: 'M12 6.5v7.1M12 17.5v.1',
  doubleExclamation: 'M9.3 6.5v7.1M9.3 17.5v.1M14.7 6.5v7.1M14.7 17.5v.1',
  cross: 'm8 8 8 8M16 8l-8 8'
};

export const MyListIndicator = ({ indicator }: { indicator?: Indicator }) => {
  if (!indicator || indicator === 'star')
    return (
      <Icon
        icon="material-star-fill"
        className={indicator ? styles.star : styles.empty}
      />
    );
  return (
    <svg
      className={styles[indicator]}
      viewBox="0 0 24 24"
      aria-hidden
      data-icon
    >
      <circle cx="12" cy="12" r="10.5" fill="currentColor" />
      <path
        d={marks[indicator]}
        fill="none"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const MyListFolder = ({ indicator }: { indicator: Indicator }) => (
  <span className={styles.folder}>
    <Icon icon="material-folder_open" />
    <span>
      <MyListIndicator indicator={indicator} />
    </span>
  </span>
);
