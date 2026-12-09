import React, { type FC } from 'react';
import { describeTerm, type Item, type UiFields } from './model.ts';
import styles from './searchCondition.module.css';

export const Not: FC = () => <span className={styles.notMark}>NOT</span>;

/** A condition as words: "NOT Age ≥ 40" */
const TermLabel: FC<{ item: Item; fields: UiFields }> = props => {
  const { item, fields } = props;
  const { field, op, value } = describeTerm(item.term, fields);
  return (
    <>
      {item.negated && <Not />}
      <span className={styles.field}>{field}</span>
      <span className={styles.op}>{op}</span>
      <span className={styles.value}>{value}</span>
    </>
  );
};

export default TermLabel;
