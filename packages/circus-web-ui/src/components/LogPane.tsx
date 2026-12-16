import type { ProgressLogLine } from '@utrad-ical/circus-api-schema';
import classnames from 'classnames';
import React, { type FC } from 'react';
import useLogScroll from '#utils/useLogScroll.ts';
import styles from './LogPane.module.css';

/**
 * Shows log lines in a small box, which follows the latest line
 * unless the user has scrolled up.
 */
const LogPane: FC<{ lines: ProgressLogLine[] }> = props => {
  const { lines } = props;
  const scroll = useLogScroll<HTMLDivElement>(lines);

  if (!lines.length) return null;
  return (
    <div className={styles.logPane} {...scroll}>
      {lines.map((line, i) => (
        <div key={i} className={classnames(styles.line, styles[line.level])}>
          {line.message}
        </div>
      ))}
    </div>
  );
};

export default LogPane;
