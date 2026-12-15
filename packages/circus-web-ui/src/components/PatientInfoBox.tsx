import React, { type FC, Fragment } from 'react';
import Icon from '#components/Icon.tsx';
import type { PatientInfo } from '@utrad-ical/circus-api-schema';
import styles from './PatientInfoBox.module.css';

const PatientInfoBox: FC<{
  compact?: boolean;
  value: PatientInfo | undefined;
}> = props => {
  const { value: pt, compact } = props;
  const space = compact ? null : '\u2002';
  if (!pt) {
    return (
      <div className={styles.patientInfoBox}>
        <div className={styles.masked}>
          <span className={styles.patientName}>
            <Icon icon="material-lock" />
            &ensp;(masked)
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.patientInfoBox}>
      <div className={compact ? styles.compact : 'main'}>
        <span
          className={styles.patientName}
          title={compact ? pt.patientName : undefined}
        >
          {pt.patientName}
        </span>
        {space}
        <span className="patient-age">{pt.age}</span>
        <span className="patient-sex">{pt.sex}</span>
      </div>
      <div className={styles.sub}>
        <span className={styles.patientId}>{pt.patientId}</span>
        {pt.birthDate && (
          <Fragment>
            {space}
            <span className="patient-birthdate">DOB: {pt.birthDate}</span>
          </Fragment>
        )}
        {typeof pt.size === 'number' && pt.size > 0 && (
          <Fragment>
            {space}
            <span className="patient-size">Ht: {pt.size}</span>
          </Fragment>
        )}
        {typeof pt.weight === 'number' && pt.weight > 0 && (
          <Fragment>
            {space}
            <span className="patient-weight">Wt: {pt.weight}</span>
          </Fragment>
        )}
      </div>
    </div>
  );
};

export default PatientInfoBox;
