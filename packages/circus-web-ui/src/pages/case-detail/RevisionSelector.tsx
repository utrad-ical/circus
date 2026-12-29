import RevisionStatusBadge from '#components/RevisionStatusBadge.tsx';
import React from 'react';
import Select from '#components/Select.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import UserDisplay from '#components/UserDisplay.tsx';
import type { SelectOptions } from '#utils/normalizeOptions.ts';
import type { CaseRevision } from '@utrad-ical/circus-api-schema';
import styles from './RevisionSelector.module.css';

const Item: React.FC<{
  value: CaseRevision;
  index: number;
  showStatus: boolean;
}> = React.memo(props => {
  const { value: revision, index, showStatus } = props;
  return (
    <span className={styles.item}>
      <strong>#{index}</strong>
      <span className="date">
        <TimeDisplay value={revision.date} />
      </span>
      {showStatus && <RevisionStatusBadge status={revision.status} />}
      {revision.description && (
        <span className={styles.description}>{revision.description}</span>
      )}
      <span className="creator">
        <UserDisplay userEmail={revision.creator} />
      </span>
    </span>
  );
});

const RevisionSelector: React.FC<{
  revisions: CaseRevision[];
  showStatus: boolean;
  selected: number;
  onSelect: (index: number) => void;
  disabled?: boolean;
}> = React.memo(props => {
  const { onSelect, revisions = [], selected, disabled, showStatus } = props;

  const handleSelect = (value: string) => {
    const index = parseInt(/(\d+)$/.exec(value)![1]);
    onSelect(index);
  };

  // We have to use string keys to preserve item order
  const opts: { [key: string]: { caption: React.ReactChild } } = {};
  revisions
    .slice()
    .reverse()
    .forEach((r, i) => {
      const originalIndex = revisions.length - i - 1;
      opts[`rev${originalIndex}`] = {
        caption: (
          <Item value={r} index={originalIndex} showStatus={showStatus} />
        )
      };
    });
  const sel = `rev${selected}`;
  return (
    <Select
      // Captions are elements, which Select renders as they are
      options={opts as SelectOptions}
      value={sel}
      onChange={handleSelect}
      disabled={disabled}
    />
  );
});

export default RevisionSelector;
