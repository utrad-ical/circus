import u from '#components/utilities.module.css';
import Panel, {
  PanelHeader,
  PanelBody,
  PanelList,
  PanelListItem
} from '#components/Panel.tsx';
import React from 'react';
import { Link, type LinkProps } from '@tanstack/react-router';
import ProjectDisplay from '#components/ProjectDisplay.tsx';
import Icon from '#components/Icon.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import styles from './HomePage.module.css';
import useLoginUser from '#utils/useLoginUser.ts';

const HomePage = () => {
  const user = useLoginUser();
  return (
    <div>
      <h1>Welcome to CIRCUS!</h1>
      <ul className={styles.menu}>
        {user.writeDomains.length > 0 && (
          <Menu
            link="/import-series"
            icon="series-import"
            title="Series Import"
            description="Upload DICOM image files directly via the browser."
          />
        )}
        <Menu
          link="/browse/series"
          icon="series-search"
          title="Series Search"
          description="Search and edit existing cases."
        />
        <Menu
          link="/browse/case"
          icon="case-search"
          title="Case Search"
          description="Search and edit existing cases."
        />
        <Menu
          link="/browse/plugin-jobs"
          icon="job-search"
          title="Plug-in Job Search"
          description="Search and view CAD results."
        />
      </ul>
      <Profile />
    </div>
  );
};
export default HomePage;

const role2str = (role: string) => {
  return role
    .replace(/Groups$/, '')
    .replace(/([A-Z])/g, (m, s) => ' ' + s.toLowerCase());
};

const MyProjects: React.FC<{}> = props => {
  const user = useLoginUser()!;
  return (
    <Panel variant="primary">
      <PanelHeader>
        <Icon icon="material-school" /> My Projects
      </PanelHeader>
      <PanelList>
        {user.accessibleProjects.map(p => (
          <PanelListItem key={p.project.projectId}>
            <div>
              <ProjectDisplay
                project={p.project}
                projectId={p.projectId}
                size="lg"
                withName
                withDescription
              />
            </div>
            <small>({p.roles.map(role2str).join(', ')})</small>
          </PanelListItem>
        ))}
      </PanelList>
    </Panel>
  );
};

const MyProfile: React.FC<{}> = props => {
  const user = useLoginUser()!;
  return (
    <Panel variant="primary">
      <PanelHeader>
        <Icon icon="material-person" /> Profile
      </PanelHeader>
      <PanelList>
        <PanelListItem>
          You are logged in as: <b>{user.description}</b>
        </PanelListItem>
        {user.globalPrivileges.indexOf('manageServer') > -1 ? (
          <PanelListItem variant="danger">
            <Icon icon="material-warning" />
            <strong>You have administrative privilege on CIRCUS DB!</strong>
            &ensp; Use this account only when you do administrative tasks.
          </PanelListItem>
        ) : null}
      </PanelList>
      <PanelBody>
        <ul className={u.plainList}>
          <li>
            <b>Login ID:</b> {user.loginId}
          </li>
          <li>
            <b>Email:</b> {user.userEmail}
          </li>
          <li>
            <b>Last login:</b> <TimeDisplay value={user.lastLoginTime} /> (from{' '}
            {user.lastLoginIp})
          </li>
          <li>
            <b>Groups:</b> {user.groups.join(', ')}
          </li>
          <li>
            <b>Domains:</b> {user.domains.join(', ')}
          </li>
        </ul>
      </PanelBody>
    </Panel>
  );
};

const Profile: React.FC<{}> = props => {
  return (
    <div className={styles.profile}>
      <MyProjects />
      <MyProfile />
    </div>
  );
};

const Menu: React.FC<{
  link: LinkProps['to'];
  icon: string;
  title: string;
  description: string;
}> = props => {
  const { link, icon, title, description } = props;
  return (
    <li>
      <Link to={link}>
        <div className={styles.img}>
          <Icon icon={`circus-${icon}`} />
        </div>
        <p>{title}</p>
      </Link>
      <p>{description}</p>
    </li>
  );
};
