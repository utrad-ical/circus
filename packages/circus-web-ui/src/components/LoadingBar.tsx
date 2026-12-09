import type { FC } from 'react';
import React from 'react';
import { useRouterState } from '@tanstack/react-router';
import styles from './LoadingBar.module.css';

/** A thin bar at the top, shown while the next page is being loaded */
const LoadingBar: FC = () => {
  const pending = useRouterState({ select: s => s.status === 'pending' });
  return pending ? <div role="progressbar" className={styles.bar} /> : null;
};

export default LoadingBar;
