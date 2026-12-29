import React, { type FC, type ReactNode, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { Series } from '@utrad-ical/circus-api-schema';
import * as mr from 'multi-integer-range';
import classnames from 'classnames';
import button from '#components/Button.module.css';
import CopyToClipboardButton from '#components/CopyToClipboardButton.tsx';
import Icon from '#components/Icon.tsx';
import MyListStar from '#components/MyListStar.tsx';
import PatientInfoBox from '#components/PatientInfoBox.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import useLoginUser from '#utils/useLoginUser.ts';
import { canModerateCases, canExecuteJobs } from '#utils/permissions.ts';
import { seriesQuery } from '../queries.ts';
import SeriesPreview from './SeriesPreview.tsx';
import styles from './SeriesDetail.module.css';

const SeriesDetail: FC = () => {
  const { uid: seriesUid } = useParams({ from: '/app/series/$uid' });
  const { data: series } = useSuspenseQuery(seriesQuery(seriesUid));
  const user = useLoginUser();
  const [expanded, setExpanded] = useState(false);
  const ranges = mr.initialize(series.images);
  const related = { q: `seriesUid:${seriesUid}` };

  return (
    <div className={classnames(styles.page, expanded && styles.expanded)}>
      <header className={styles.heading}>
        <div className={styles.title}>
          <h1>
            <Icon icon="circus-series" /> Series Detail
          </h1>
          <MyListStar resourceType="series" resourceId={seriesUid} />
        </div>
        <div className={styles.actions}>
          <Link to="/browse/case" search={related} className={button.button}>
            <Icon icon="circus-case-search" /> Related Cases
          </Link>
          <Link
            to="/browse/plugin-jobs"
            search={related}
            className={button.button}
          >
            <Icon icon="circus-job-search" /> Related Jobs
          </Link>
          <Link
            to="/new-case/$seriesUid"
            disabled={!user.accessibleProjects.some(canModerateCases)}
            params={{ seriesUid }}
            className={classnames(button.button, button.primary)}
          >
            <Icon icon="circus-case" /> New Case
          </Link>
          <Link
            to="/new-job/$seriesUid"
            disabled={!user.accessiblePlugins.some(canExecuteJobs)}
            params={{ seriesUid }}
            className={classnames(button.button, button.primary)}
          >
            <Icon icon="circus-job" /> New Job
          </Link>
        </div>
      </header>
      <div className={styles.columns}>
        <SeriesPreview
          key={seriesUid + ':' + series.images}
          seriesUid={seriesUid}
          ranges={ranges}
          expanded={expanded}
          onToggleExpanded={() => setExpanded(value => !value)}
        />
        <SeriesInfo series={series} count={mr.length(ranges)} />
        <Parameters parameters={series.parameters} />
      </div>
    </div>
  );
};

const Field: FC<{ label: string; children: ReactNode }> = props => {
  const { label, children } = props;
  if (children == null || children === '') return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
};

const formatValue = (value: unknown): string => {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

const mm = (value: unknown) =>
  value != null && value !== '' ? formatValue(value) + ' mm' : null;

const SeriesInfo: FC<{ series: Series; count: number }> = props => {
  const { series, count } = props;
  const { parameters, images } = series;
  const { pixelSpacingX, pixelSpacingY, SliceThickness, SpacingBetweenSlices } =
    parameters;

  return (
    <div className={styles.info}>
      <section>
        <h2 className={styles.description}>
          {series.modality && <span>{series.modality}</span>}
          {series.seriesDescription || 'No series description'}
        </h2>
        <div className={styles.patient}>
          <Icon icon="material-person" size="lg" />
          <PatientInfoBox value={series.patientInfo} />
        </div>
        <dl className={styles.fields}>
          <Field label="Series date">
            <TimeDisplay value={series.seriesDate} invalidLabel="—" />
          </Field>
          <Field label="Body part">{series.bodyPart}</Field>
          <Field label="Images">
            {count} <span className={styles.secondary}>(#{images})</span>
          </Field>
          <Field label="Dimensions">
            {series.width} × {series.height} px
          </Field>
          <Field label="Pixel spacing">
            {pixelSpacingX != null && pixelSpacingY != null
              ? `${pixelSpacingX} × ${pixelSpacingY} mm`
              : null}
          </Field>
          <Field label="Slice thickness">{mm(SliceThickness)}</Field>
          <Field label="Slice spacing">{mm(SpacingBetweenSlices)}</Field>
          <Field label="Series UID">
            <CopyableValue value={series.seriesUid} />
          </Field>
          <Field label="Study UID">
            <CopyableValue value={series.studyUid} />
          </Field>
        </dl>
      </section>
      <section>
        <h3>Acquisition</h3>
        <dl className={styles.fields}>
          <Field label="Manufacturer">{series.manufacturer || '—'}</Field>
          <Field label="Model">{series.modelName}</Field>
          <Field label="Station">{series.stationName}</Field>
        </dl>
        <h3>Series record</h3>
        <dl className={styles.fields}>
          <Field label="Domain">{series.domain}</Field>
          <Field label="Imported">
            <TimeDisplay value={series.createdAt} invalidLabel="—" />
          </Field>
          <Field label="Updated">
            <TimeDisplay value={series.updatedAt} invalidLabel="—" />
          </Field>
        </dl>
      </section>
    </div>
  );
};

const CopyableValue: FC<{ value: string }> = props => {
  const { value } = props;
  return (
    <div className={styles.copyable}>
      <span>{value}</span>
      <CopyToClipboardButton size="xsmall" string={value} />
    </div>
  );
};

const Parameters: FC<{ parameters: Series['parameters'] }> = props => {
  const { parameters } = props;
  const entries = Object.entries(parameters);
  if (!entries.length) return null;
  return (
    <details className={styles.parameters}>
      <summary>
        Parameters <span className={styles.secondary}>({entries.length})</span>
      </summary>
      <dl className={styles.fields}>
        {entries.map(([key, value]) => (
          <Field key={key} label={key}>
            <CopyableValue value={formatValue(value)} />
          </Field>
        ))}
      </dl>
    </details>
  );
};

export default SeriesDetail;
