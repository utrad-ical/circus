import Input from '#components/Input.tsx';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import { DialogBody, DialogFooter, DialogHeader } from '#components/Dialog.tsx';
import MenuItem from '#components/MenuItem.tsx';
import type { CaseRevision } from '@utrad-ical/circus-api-schema';
import React, { Fragment, useState } from 'react';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './SaveModal.module.css';

interface Template {
  title: string;
  messages: string[];
}

const SaveModal: React.FC<{
  value: string;
  revisionHistory: CaseRevision[];
  onHide: () => void;
  onOkClick: (props: any) => void;
}> = props => {
  const { revisionHistory, onHide, onOkClick } = props;
  const [value, setValue] = useState(props.value);
  const handleChange = (event: any) => {
    setValue(event.target.value);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      event.key === 'Enter' &&
      // Safari reports the IME confirmation with keyCode 229
      !event.nativeEvent.isComposing &&
      event.keyCode !== 229
    ) {
      // Closing the dialog restores focus to Save before Enter activates it.
      event.preventDefault();
      onOkClick(value);
    }
  };
  const handleSelectTemplate = (template: string) => {
    setValue(template);
  };

  const user = useLoginUser();
  const revisionMessageTemplates = user.preferences.revisionMessageTemplates;
  const templates: Template[] = revisionMessageTemplates
    ? [{ title: 'Saved templates', messages: revisionMessageTemplates }]
    : [];
  revisionHistory.length > 0 &&
    templates.push({
      title: 'Revision history',
      messages: Array.from(
        new Set(revisionHistory.map(revision => revision.description).sort())
      )
    });

  return (
    <div className={styles.saveModal}>
      <DialogHeader>Save</DialogHeader>
      <DialogBody>
        <label>Revision message</label>
        <Input
          data-autofocus
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
        {templates.length > 0 && (
          <DropdownButton
            className={styles.templates}
            title={<Icon icon="material-replay" />}
          >
            {templates.map((template, index) => (
              <Fragment key={index}>
                {index !== 0 && <MenuItem divider />}
                <MenuItem header>{template.title}</MenuItem>
                {template.messages.map((message, i) => (
                  <MenuItem
                    key={i}
                    onClick={() => handleSelectTemplate(message)}
                  >
                    {message}
                  </MenuItem>
                ))}
              </Fragment>
            ))}
          </DropdownButton>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="link" onClick={onHide}>
          Cancel
        </Button>
        <Button onClick={() => onOkClick(value)} variant="primary">
          OK
        </Button>
      </DialogFooter>
    </div>
  );
};

export default SaveModal;
