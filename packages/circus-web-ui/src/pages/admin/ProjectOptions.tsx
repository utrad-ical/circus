import Icon from '#components/Icon.tsx';
import {
  editableLabelType,
  revisionStatus,
  type Project
} from '@utrad-ical/circus-api-schema';
import React, { useState } from 'react';
import Alert from '#components/Alert.tsx';
import type { Editor } from '#components/editorTypes.tsx';
import RevisionStatusBadge from '#components/RevisionStatusBadge.tsx';
import Switch from '#components/Switch.tsx';
import styles from './ProjectOptions.module.css';

export const RevisionStatusEditor: Editor<
  Project['revisionStatus']
> = props => {
  const { value, onChange, disabled } = props;
  const { enabled, options } = value;
  const [original] = useState(value);
  const removed = enabled
    ? original.options.some(status => !options.includes(status))
    : original.enabled;
  return (
    <>
      <Switch
        aria-label="Revision Status"
        offLabel="Disabled"
        onLabel="Enabled"
        disabled={disabled}
        value={enabled}
        onChange={enabled => onChange({ ...value, enabled })}
      />
      {enabled && (
        <div className={styles.options}>
          {revisionStatus.options.map(status => (
            <label key={status}>
              <input
                type="checkbox"
                disabled={
                  disabled || status === 'draft' || status === 'approved'
                }
                checked={options.includes(status)}
                onChange={event =>
                  onChange({
                    enabled,
                    options: revisionStatus.options.filter(s =>
                      s === status ? event.target.checked : options.includes(s)
                    )
                  })
                }
              />
              <RevisionStatusBadge status={status} />
            </label>
          ))}
        </div>
      )}
      {removed && (
        <Alert variant="warning" className={styles.warning}>
          Existing revisions keep their statuses.{' '}
          {enabled
            ? 'Unchecked statuses will no longer be available for new revisions.'
            : 'New revisions will be saved without a status.'}
        </Alert>
      )}
    </>
  );
};

export const AllowedLabelTypesEditor: Editor<
  Project['allowedLabelTypes']
> = props => {
  const { value, onChange, disabled } = props;
  const all = editableLabelType.options;
  const allowed = value ?? all;
  const [original] = useState(allowed);
  return (
    <>
      <div className={styles.options}>
        {all.map(type => (
          <label key={type}>
            <input
              type="checkbox"
              disabled={disabled}
              checked={allowed.includes(type)}
              onChange={event => {
                const next = all.filter(t =>
                  t === type ? event.target.checked : allowed.includes(t)
                );
                onChange(next.length === all.length ? null : next);
              }}
            />
            <Icon icon={`circus-annotation-${type}`} />
            {type[0].toUpperCase() + type.slice(1)}
          </label>
        ))}
      </div>
      {original.some(type => !allowed.includes(type)) && (
        <Alert variant="warning" className={styles.warning}>
          Existing labels are preserved. To save a new revision, remove or
          convert any labels of unchecked types.
        </Alert>
      )}
    </>
  );
};
