import {
  revisionStatus,
  type RevisionStatus
} from '@utrad-ical/circus-api-schema';
import React from 'react';
import { PhysicalTag } from './Tag.tsx';

export const statusLabels: Record<RevisionStatus, string> = {
  draft: 'Draft',
  review: 'Review',
  returned: 'Returned',
  revised: 'Revised',
  verified: 'Verified',
  rejected: 'Rejected',
  approved: 'Approved'
};

const statusColors: Record<RevisionStatus, string> = {
  draft: 'var(--muted)',
  review: '#67d3e9',
  returned: 'var(--warning)',
  revised: '#ab80df',
  verified: '#3972bf',
  rejected: 'var(--danger)',
  approved: 'var(--success)'
};

const RevisionStatusBadge = (props: { status: string | null }) => {
  const { status } = props;
  if (!status) return null;
  const preset = revisionStatus.safeParse(status);
  return (
    <PhysicalTag
      outlined
      name={preset.success ? statusLabels[preset.data] : status}
      color={preset.success ? statusColors[preset.data] : 'var(--muted)'}
    />
  );
};

export default RevisionStatusBadge;
