import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PluginJob, PluginJobPatch } from '@utrad-ical/circus-api-schema';
import Button from '#components/Button.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import MenuItem from '#components/MenuItem.tsx';
import { ActionPopover, ConfirmPanel } from '#components/ActionPopover.tsx';
import { api } from '#utils/api.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import { isSessionUserChangedError } from '#utils/sessionUserCheck.ts';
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
    mutationFn: (change: PluginJobPatch) =>
      api((admin ? 'admin/plugin-job-queue/' : 'plugin-jobs/') + job.jobId, {
        method: 'PATCH',
        data: change,
        handleErrors: [409, 422]
      }),
    onError: error => {
      if (!(error instanceof ApiHttpError) || isSessionUserChangedError(error))
        return;
      if (error.response.status === 409)
        notify('This job has already started.', 'warning');
      if (error.response.status === 422)
        notify('This action is no longer available for the job.', 'warning');
    },
    onSuccess: (_, change) => {
      if ('status' in change && change.status === 'cancelled')
        notify('Cancellation requested.');
    },
    onSettled: () =>
      Promise.all(
        ['plugin-jobs', 'plugin-job-queue', 'admin/plugin-job-queue'].map(key =>
          invalidateLists(client, key)
        )
      )
  });
  return {
    canView: !!roles?.includes('readPlugin'),
    canCancel,
    canInvalidate: !admin && manager && job.status === 'finished',
    canPrioritize: manager && waiting,
    setPriority: (priority: number) => mutate({ priority }),
    cancel: (kill: boolean) => mutate({ status: 'cancelled', kill }),
    invalidate: () => mutate({ status: 'invalidated' }),
    isPending
  };
};

export const CancelJobPanel = (props: {
  job: JobSummary;
  onConfirm: (kill: boolean) => void;
}) => {
  const { job, onConfirm } = props;
  // A queue refresh must never upgrade an open confirmation to a kill.
  const [kill] = React.useState(job.status === 'processing');
  return (
    <ConfirmPanel
      heading={kill ? 'Cancel this running job?' : 'Cancel this queued job?'}
      tone={kill ? 'danger' : 'warning'}
      cancelLabel="Keep job"
      submitLabel="Cancel job"
      onSubmit={() => onConfirm(kill)}
    >
      {kill
        ? 'Any progress will be lost.'
        : 'The job will be removed from the queue.'}
    </ConfirmPanel>
  );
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
        <ActionPopover
          size="small"
          title="Cancel"
          popupLabel="Cancel job"
          align="end"
          disabled={a.isPending}
        >
          <CancelJobPanel job={job} onConfirm={a.cancel} />
        </ActionPopover>
      )}
    </>
  );
};
