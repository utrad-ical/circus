import React from 'react';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Button from '#components/Button.tsx';
import {
  changed,
  editMatrix,
  labels,
  type Matrix,
  type Permission,
  type Row
} from './permissions.ts';
import styles from './PermissionsAdmin.module.css';

const BulkActions = (props: {
  label: string;
  onChange: (checked: boolean) => void;
}) => {
  const { label, onChange } = props;
  return (
    <span className={styles.bulk}>
      <Button
        size="xsmall"
        variant="link"
        icon="material-add"
        title={`Grant all — ${label}`}
        onClick={() => onChange(true)}
      />
      <Button
        size="xsmall"
        variant="link"
        icon="material-remove"
        title={`Clear all — ${label}`}
        onClick={() => onChange(false)}
      />
    </span>
  );
};

const PermissionGrid = (props: {
  matrix: Matrix;
  byGroup: boolean;
  onChange: (matrix: Matrix) => void;
}) => {
  const { matrix, byGroup, onChange } = props;
  const { columns, rows, kind } = matrix;
  const title = byGroup
    ? { domain: 'Domains', project: 'Projects', plugin: 'CAD Plug-ins' }[kind]
    : 'Groups';
  const bulk = (label: string, row?: Row, key?: Permission) => (
    <BulkActions
      label={label}
      onChange={checked => onChange(editMatrix(matrix, checked, row, key))}
    />
  );
  return (
    <div className={styles.scroll}>
      <table className={styles.grid} aria-label={title}>
        <thead>
          <tr>
            <th scope="col">
              {title} <small>({rows.length})</small>
            </th>
            {columns.map(key => (
              <th key={key} scope="col">
                {labels[key]}
                {bulk(labels[key], undefined, key)}
              </th>
            ))}
            <th scope="col">All</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const name = byGroup ? row.target.name : row.group.groupName;
            return (
              <tr key={byGroup ? row.target.id : row.group.groupId}>
                <th scope="row">
                  <span className={styles.name}>
                    {byGroup && row.target.icon && (
                      <BodyPartIcon icon={row.target.icon} />
                    )}
                    {name}
                  </span>
                </th>
                {columns.map(key => {
                  const checked = row.granted.has(key);
                  const change = changed(row, key)
                    ? checked
                      ? 'Granted'
                      : 'Removed'
                    : undefined;
                  return (
                    <td key={key} data-change={change}>
                      <label title={change}>
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`${name} — ${labels[key]}`}
                          onChange={event =>
                            onChange(
                              editMatrix(matrix, event.target.checked, row, key)
                            )
                          }
                        />
                      </label>
                    </td>
                  );
                })}
                <td>{bulk(name, row)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <p>No {title.toLowerCase()} available.</p>}
    </div>
  );
};
export default PermissionGrid;
