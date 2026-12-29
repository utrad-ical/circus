import {
  revisionStatus,
  type RevisionStatus
} from '@utrad-ical/circus-api-schema';
import classnames from 'classnames';
import React from 'react';
import Badge from './Badge.tsx';
import styles from './RevisionStatusBadge.module.css';

export const statusLabels: Record<RevisionStatus, string> = {
  draft: 'Draft',
  review: 'Review',
  returned: 'Returned',
  revised: 'Revised',
  verified: 'Verified',
  rejected: 'Rejected',
  approved: 'Approved'
};

const RevisionStatusBadge = (props: { status: string | null }) => {
  const { status } = props;
  if (!status) return null;
  const preset = revisionStatus.safeParse(status);
  return (
    <Badge
      className={classnames(
        styles.status,
        preset.success && styles[preset.data]
      )}
    >
      {preset.success ? statusLabels[preset.data] : status}
    </Badge>
  );
};

export default RevisionStatusBadge;
