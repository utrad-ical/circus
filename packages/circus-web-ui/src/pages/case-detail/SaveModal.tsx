import Input from '#components/Input.tsx';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import { DialogBody, DialogFooter, DialogHeader } from '#components/Dialog.tsx';
import MenuItem from '#components/MenuItem.tsx';
import RevisionStatusBadge from '#components/RevisionStatusBadge.tsx';
import {
  revisionStatus,
  type CaseRevision,
  type Project,
  type RevisionStatus
} from '@utrad-ical/circus-api-schema';
import React, { type FC, Fragment, useId, useState } from 'react';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './SaveModal.module.css';

const SaveModal: FC<{
  settings: Project['revisionStatus'];
  revisionHistory: CaseRevision[];
  onHide: () => void;
  onSave: (message: string, status: RevisionStatus | null) => void;
}> = props => {
  const { settings, revisionHistory, onHide, onSave } = props;
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<RevisionStatus>('draft');
  const id = useId();
  const save = () => onSave(message, settings.enabled ? status : null);
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      event.key === 'Enter' &&
      // Safari reports the IME confirmation with keyCode 229
      !event.nativeEvent.isComposing &&
      event.keyCode !== 229
    ) {
      // Closing the dialog restores focus to Save before Enter activates it.
      event.preventDefault();
      save();
    }
  };

  const { revisionMessageTemplates = [] } = useLoginUser().preferences;
  const history = revisionHistory
    .map(r => r.description)
    .reverse()
    .filter(text => !revisionMessageTemplates.includes(text));
  const templates = [
    { title: 'Saved templates', messages: revisionMessageTemplates },
    { title: 'Revision history', messages: history }
  ]
    .map(group => ({
      ...group,
      messages: [...new Set(group.messages.filter(text => text.trim()))]
    }))
    .filter(group => group.messages.length);

  return (
    <>
      <DialogHeader>Save Revision</DialogHeader>
      <DialogBody>
        <div className={styles.fields}>
          {settings.enabled && (
            <>
              <span id={id + '-status'}>Status</span>
              <div
                className={styles.statuses}
                role="radiogroup"
                aria-labelledby={id + '-status'}
              >
                {revisionStatus.options
                  .filter(s => settings.options.includes(s))
                  .map(s => (
                    <label key={s}>
                      <input
                        type="radio"
                        name={id}
                        checked={status === s}
                        onChange={() => setStatus(s)}
                        onKeyDown={handleKeyDown}
                      />
                      <RevisionStatusBadge status={s} />
                    </label>
                  ))}
              </div>
            </>
          )}
          <label htmlFor={id}>Message</label>
          <div className={styles.message}>
            <Input
              id={id}
              data-autofocus
              placeholder="Optional message"
              value={message}
              onChange={ev => setMessage(ev.target.value)}
              onKeyDown={handleKeyDown}
            />
            {templates.length > 0 && (
              <DropdownButton
                align="end"
                aria-label="Templates and revision history"
                buttonTitle="Templates and revision history"
                title={<Icon icon="material-replay" />}
              >
                {templates.map(({ title, messages }, index) => (
                  <Fragment key={title}>
                    {index !== 0 && <MenuItem divider />}
                    <MenuItem header>{title}</MenuItem>
                    {messages.map(text => (
                      <MenuItem key={text} onSelect={() => setMessage(text)}>
                        {text}
                      </MenuItem>
                    ))}
                  </Fragment>
                ))}
              </DropdownButton>
            )}
          </div>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="link" onClick={onHide}>
          Cancel
        </Button>
        <Button onClick={save} variant="primary">
          Save
        </Button>
      </DialogFooter>
    </>
  );
};

export default SaveModal;
