import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PluginJob, PluginJobPatch } from '@utrad-ical/circus-api-schema';
import Button from '#components/Button.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import MenuItem from '#components/MenuItem.tsx';
import { confirm } from '#components/dialogs.tsx';
import { api } from '#utils/api.ts';
import { invalidateLists } from '#utils/searchList.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import useShowMessage from '#utils/useShowMessage.ts';

export type JobSummary = Pick<
  PluginJob,
  | 'status'
  | 'jobId'
  | 'userEmail'
  | 'pluginId'
  | 'priority'
  | 'execution'
  | 'waitingReason'
>;
const priorities = [
  { value: -10, label: 'Low' },
  { value: 0, label: 'Normal' },
  { value: 10, label: 'High' }
];

export const priorityLabel = (value: number) =>
  priorities.find(p => p.value === value)?.label ?? String(value);

export const PriorityPicker = (props: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) => {
  const { value, onChange, disabled } = props;
  return (
    <DropdownButton
      size="small"
      disabled={disabled}
      title={priorityLabel(value)}
      onSelect={onChange}
    >
      {priorities.map(p => (
        <MenuItem
          key={p.value}
          type="radio"
          checked={p.value === value}
          eventKey={p.value}
        >
          {p.label}
        </MenuItem>
      ))}
    </DropdownButton>
  );
};

const phases = {
  preparing: 'Preparing input',
  submitting: 'Sending input',
  running: 'Running CAD',
  cancelling: 'Stopping CAD',
  collectingLogs: 'Collecting logs',
  retrieving: 'Receiving results',
  validating: 'Validating results'
};
const reasons = {
  full: 'Waiting for a runner slot',
  unavailable: 'Runner unavailable',
  missing: 'No runner has this plug-in',
  disabled: 'Disabled on all matching runners',
  uploadLimit: 'Waiting for an upload slot'
};

export function jobStage(job: JobSummary) {
  if (job.status === 'in_queue')
    return job.waitingReason ? reasons[job.waitingReason] : 'Queued';
  if (job.status !== 'processing')
    return {
      failed: 'Failed',
      cancelled: 'Cancelled',
      finished: 'Finished',
      invalidated: 'Invalidated'
    }[job.status];
  const ex = job.execution;
  if (!ex) return 'Processing';
  if (ex.unreachableSince)
    return ex.cancelRequested
      ? 'Cancellation unconfirmed · Reconnecting'
      : 'Reconnecting to runner';
  if (ex.cancelRequested) return 'Cancellation requested';
  return phases[ex.phase];
}

type Change = PluginJobPatch | { abandon: true };
export const useJobControls = (job: JobSummary, admin = false) => {
  const user = useLoginUser();
  const roles = user.accessiblePlugins.find(
    p => p.pluginId === job.pluginId
  )?.roles;
  const manager = admin || !!roles?.includes('manageJobs');
  const owner =
    job.userEmail === user.userEmail && roles?.includes('executePlugin');
  const waiting = job.status === 'in_queue';
  const ex = job.execution;
  const processing = job.status === 'processing' && ex;
  const canCancel =
    (manager || owner) &&
    (waiting ||
      (processing &&
        !ex.cancelRequested &&
        ['preparing', 'submitting', 'running'].includes(ex.phase)));
  const client = useQueryClient();
  const notify = useShowMessage();
  const { mutate, isPending } = useMutation({
    mutationFn: (change: Change) =>
      api((admin ? 'admin/plugin-job-queue/' : 'plugin-jobs/') + job.jobId, {
        method: 'PATCH',
        data: change
      }),
    onSuccess: (_, change) => {
      if ('status' in change && change.status === 'cancelled')
        notify('Cancellation requested.');
      if ('abandon' in change)
        notify('Tracking stopped. CAD may still be running.', 'warning');
    },
    onSettled: () =>
      Promise.all(
        ['plugin-jobs', 'plugin-job-queue', 'admin/plugin-job-queue'].map(key =>
          invalidateLists(client, key)
        )
      )
  });
  const cancel = async () => {
    if (await confirm('Cancel this job?')) mutate({ status: 'cancelled' });
  };
  const abandon = async () => {
    if (
      await confirm(
        'Stop tracking this job and mark it as failed? The CAD container may still be running.'
      )
    )
      mutate({ abandon: true });
  };
  const invalidate = async () => {
    if (await confirm('Invalidate this job?'))
      mutate({ status: 'invalidated' });
  };
  return {
    canView: !!roles?.includes('readPlugin'),
    canCancel,
    canAbandon: admin && processing && !!ex.unreachableSince,
    canInvalidate: !admin && manager && job.status === 'finished',
    canPrioritize: manager && waiting,
    setPriority: (priority: number) => mutate({ priority }),
    cancel,
    abandon,
    invalidate,
    isPending
  };
};

export const JobPriority = (props: { job: JobSummary; admin?: boolean }) => {
  const { job, admin } = props;
  const actions = useJobControls(job, admin);
  const value = job.priority ?? 0;
  return actions.canPrioritize ? (
    <PriorityPicker
      value={value}
      onChange={actions.setPriority}
      disabled={actions.isPending}
    />
  ) : (
    <>{job.priority === undefined ? '–' : priorityLabel(value)}</>
  );
};

export const JobActions = (props: {
  job: JobSummary;
  admin?: boolean;
  view?: () => void;
}) => {
  const { job, admin, view } = props;
  const a = useJobControls(job, admin);
  return (
    <>
      {view && a.canView && (
        <Button size="small" variant="primary" onClick={view}>
          View
        </Button>
      )}
      {a.canCancel && (
        <>
          {' '}
          <Button size="small" onClick={a.cancel} disabled={a.isPending}>
            Cancel
          </Button>
        </>
      )}
      {a.canAbandon && (
        <>
          {' '}
          <Button
            size="small"
            variant="danger"
            disabled={a.isPending}
            onClick={a.abandon}
          >
            Stop tracking
          </Button>
        </>
      )}
    </>
  );
};
