import React, { type MouseEvent, type ReactNode, useContext } from 'react';
import { useSetAtom } from 'jotai';
import { nextPreviousListAtom } from '#utils/searchList.ts';
import { ResultIdsContext } from '#components/SearchResultsView.tsx';
import type { IconDefinition } from '@utrad-ical/circus-api-schema';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import MenuItem from '#components/MenuItem.tsx';
import Icon from '#components/Icon.tsx';
import { useCopyToClipboard } from '#components/CopyToClipboardButton.tsx';
import styles from './SearchResults.module.css';

export const resultLinkProps = (onOpen?: () => void) => ({
  draggable: false,
  onClick(event: MouseEvent<HTMLAnchorElement>) {
    // Releasing a text selection inside a link also fires a click.
    const selection = window.getSelection();
    if (
      event.detail > 0 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.altKey &&
      selection?.type === 'Range' &&
      selection.containsNode(event.currentTarget, true)
    ) {
      event.preventDefault();
      return;
    }
    onOpen?.();
  }
});

export const useRememberResults = () => {
  const ids = useContext(ResultIdsContext);
  const setList = useSetAtom(nextPreviousListAtom);
  return () => setList(ids);
};

export const ResultName = (props: {
  name: string;
  icon?: IconDefinition;
  description?: string;
  version?: string;
}) => {
  const { name, icon, description, version } = props;
  return (
    <span
      className={styles.name}
      title={[name, description].filter(Boolean).join('\n')}
    >
      {icon && <BodyPartIcon icon={icon} size="lg" />}
      <span>
        <strong className={styles.clamp}>{name}</strong>
        {version && <span className={styles.version}>v{version}</span>}
      </span>
    </span>
  );
};

const CopyIdentifier = (props: { label: string; id: string }) => {
  const { label, id } = props;
  const { copy, copied, icon } = useCopyToClipboard(id);
  return (
    <MenuItem keepOpen onClick={copy}>
      <span
        className={styles.identifier}
        title={copied ? 'Copied' : 'Copy ' + label}
      >
        <span>{label}</span>
        <code>{id}</code>
        <Icon icon={icon} size="sm" />
      </span>
    </MenuItem>
  );
};

export const ResultActions = (props: {
  ids: Record<string, string>;
  children?: ReactNode;
  afterIds?: ReactNode;
  editor?: ReactNode;
  onClose?: () => void;
}) => {
  const { ids, children, afterIds, editor, onClose } = props;
  return (
    <DropdownButton
      size="small"
      title={<Icon icon="material-more_horiz" />}
      aria-label="Actions"
      editor={editor}
      onClose={onClose}
      align="end"
      noCaret
    >
      {children}
      {children && <MenuItem divider />}
      {Object.entries(ids).map(([label, id]) => (
        <CopyIdentifier key={label} label={label} id={id} />
      ))}
      {afterIds && <MenuItem divider />}
      {afterIds}
    </DropdownButton>
  );
};
