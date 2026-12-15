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

// Use the row's real link so keyboard and pointer navigation have the same effect.
export function followRowLink(
  _index: number,
  _item: unknown,
  event: MouseEvent<HTMLTableRowElement>
) {
  const target = event.target;
  if (
    !(target instanceof Element) ||
    event.defaultPrevented ||
    target.closest(
      'a, button, input, [popover], td:first-child, td:last-child'
    ) ||
    !window.getSelection()?.isCollapsed
  )
    return;
  const link = event.currentTarget.querySelector<HTMLAnchorElement>('a[href]');
  if (!link) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey) {
    window.open(link.href, '_blank', 'noopener');
  } else link.click();
}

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
}) => {
  const { ids, children } = props;
  return (
    <DropdownButton
      size="small"
      title={<Icon icon="material-more_horiz" />}
      aria-label="Actions"
      align="end"
      noCaret
    >
      {children}
      {children && <MenuItem divider />}
      {Object.entries(ids).map(([label, id]) => (
        <CopyIdentifier key={label} label={label} id={id} />
      ))}
    </DropdownButton>
  );
};
