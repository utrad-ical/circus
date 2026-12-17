import type { Series } from '@utrad-ical/circus-api-schema';
import {
  describePartialVolumeDescriptor,
  type PartialVolumeDescriptor
} from '@utrad-ical/circus-rs';
import classNames from 'classnames';
import * as mr from 'multi-integer-range';
import React, { type FC, type ReactNode } from 'react';
import { ActionPopover, PopoverPanel } from './ActionPopover.tsx';
import CopyToClipboardButton from './CopyToClipboardButton.tsx';
import Icon from './Icon.tsx';
import TimeDisplay from './TimeDisplay.tsx';
import table from './table.module.css';
import styles from './SeriesInfoPopover.module.css';

type SeriesInfoProps = {
  series: Series;
  pvd: PartialVolumeDescriptor | 'auto';
};

const SeriesInfoPopover: FC<SeriesInfoProps> = props => (
  <ActionPopover
    title={<Icon icon="material-info" />}
    aria-label="Series information"
    popupLabel="Series information"
    variant="link"
  >
    <SeriesInfo {...props} />
  </ActionPopover>
);

export default SeriesInfoPopover;

const SeriesInfo: FC<SeriesInfoProps> = props => {
  const { series, pvd } = props;

  const images = mr.initialize(series.images);
  const full =
    !pvd ||
    (pvd !== 'auto' &&
      mr.min(images) === pvd.start &&
      mr.max(images) === pvd.end &&
      pvd.delta === 1);

  const data: Record<string, ReactNode> = {
    Modality: series.modality,
    'Series Description': series.seriesDescription,
    'Width / Height': `${series.width} / ${series.height}`,
    Images: (
      <>
        {series.images}
        {pvd === 'auto' ? (
          ' (auto)'
        ) : full ? (
          <> (Full)</>
        ) : (
          <>
            {' '}
            (<b>Partial:</b> {describePartialVolumeDescriptor(pvd)})
          </>
        )}
      </>
    ),
    'Series Instance UID': (
      <>
        {series.seriesUid}{' '}
        <CopyToClipboardButton size="xsmall" string={series.seriesUid} />
      </>
    ),
    'Study Instance UID': (
      <>
        {series.studyUid}{' '}
        <CopyToClipboardButton size="xsmall" string={series.studyUid} />
      </>
    ),
    'Series Date': <TimeDisplay value={series.seriesDate} invalidLabel="—" />,
    Model: `${series.modelName} (${series.manufacturer})`
  };

  return (
    <PopoverPanel
      heading="Series information"
      icon="circus-series"
      className={styles.seriesInfo}
    >
      <table
        className={classNames(table.table, table.condensed, table.striped)}
      >
        <tbody>
          {Object.keys(data).map(k => (
            <tr key={k}>
              <th>{k}</th>
              <td>{data[k]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PopoverPanel>
  );
};
