import Button from '#components/Button.tsx';
import React from 'react';
import useLoginUser from '#utils/useLoginUser.ts';
import { Link, Navigate, type LinkProps } from '@tanstack/react-router';
import AdminContainer from './AdminContainer.tsx';
import styles from './AdminIndex.module.css';

const Btn: React.FC<{
  to: LinkProps['to'];
  link: string;
  glyph: string;
}> = ({ to, link, glyph }) => (
  <Link to={to}>
    <Button variant="primary" size="large" icon={glyph}>
      {link}
    </Button>
  </Link>
);

const AdminIndex: React.FC = () => {
  const { globalPrivileges } = useLoginUser();
  if (
    globalPrivileges.includes('manageUsers') &&
    !globalPrivileges.includes('manageServer')
  )
    return <Navigate to="/admin/user" replace />;
  return (
    <AdminContainer
      title="Administration"
      icon="circus-administration"
      className="admin-index"
    >
      <div className={styles.row}>
        <Btn
          to="/admin/general"
          link="Server Configuration"
          glyph="material-grid_view"
        />
      </div>
      <div className={styles.row}>
        <Btn to="/admin/group" link="Groups" glyph="material-groups" />
        <Btn to="/admin/user" link="Users" glyph="material-person" />
        <Btn to="/admin/permissions" link="Permissions" glyph="material-lock" />
      </div>
      <h3>CIRCUS DB</h3>
      <div className={styles.row}>
        <Btn to="/admin/project" link="Projects" glyph="material-school" />
      </div>
      <h3>CIRCUS CS</h3>
      <div className={styles.row}>
        <Btn to="/admin/job-runners" link="Job Runners" glyph="material-dns" />
        <Btn to="/admin/plugins" link="CAD Plug-ins" glyph="circus-app" />
      </div>
      <div className={styles.row}>
        <Btn to="/admin/auto-run" link="Auto Run" glyph="material-autorenew" />
        <Btn
          to="/admin/plugin-job-queue"
          link="Job Queue"
          glyph="material-pending_actions"
        />
      </div>
    </AdminContainer>
  );
};

export default AdminIndex;
