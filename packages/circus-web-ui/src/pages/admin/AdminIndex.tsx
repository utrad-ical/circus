import Icon from '#components/Icon.tsx';
import React from 'react';
import useLoginUser from '#utils/useLoginUser.ts';
import { Link, Navigate, type LinkProps } from '@tanstack/react-router';
import AdminContainer from './AdminContainer.tsx';
import styles from './AdminIndex.module.css';

const Item = (props: {
  to: LinkProps['to'];
  icon: string;
  title: string;
  children: string;
}) => {
  const { to, icon, title, children } = props;
  return (
    <Link to={to} className={styles.item}>
      <span className={styles.tile}>
        <Icon icon={icon} />
      </span>
      <span>
        <strong>{title}</strong>
        <small>{children}</small>
      </span>
      <Icon icon="material-chevron_right" className={styles.arrow} />
    </Link>
  );
};

const AdminIndex = () => {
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
      className={styles.page}
    >
      <section>
        <h2>General</h2>
        <nav className={styles.grid} aria-label="General">
          <Item
            to="/admin/general"
            title="Server Configuration"
            icon="material-grid_view"
          >
            Domains and the default import destination
          </Item>
        </nav>
      </section>
      <section>
        <h2>User Management</h2>
        <nav className={styles.grid} aria-label="User Management">
          <Item to="/admin/group" title="Groups" icon="material-groups">
            Group names and global privileges
          </Item>
          <Item to="/admin/user" title="Users" icon="material-person">
            Accounts and group memberships
          </Item>
          <Item
            to="/admin/permissions"
            title="Permissions"
            icon="material-admin_panel_settings"
          >
            Access to domains, projects and plug-ins
          </Item>
        </nav>
      </section>
      <section>
        <h2>CIRCUS DB</h2>
        <nav className={styles.grid} aria-label="CIRCUS DB">
          <Item to="/admin/project" title="Projects" icon="material-school">
            Tags, attributes and window presets
          </Item>
        </nav>
      </section>
      <section>
        <h2>CIRCUS CS</h2>
        <nav className={styles.grid} aria-label="CIRCUS CS">
          <Item to="/admin/job-runners" title="Job Runners" icon="material-dns">
            Runner health and plug-in availability
          </Item>
          <Item to="/admin/plugins" title="CAD Plug-ins" icon="circus-app">
            Plug-in registration and input requirements
          </Item>
          <Item to="/admin/auto-run" title="Auto Run" icon="material-autorenew">
            Rules and schedules for automatic jobs
          </Item>
          <Item
            to="/admin/plugin-job-queue"
            title="Job Queue"
            icon="material-pending_actions"
          >
            Job status and priorities
          </Item>
        </nav>
      </section>
    </AdminContainer>
  );
};

export default AdminIndex;
