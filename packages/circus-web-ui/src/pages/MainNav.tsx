import { MyListIndicator } from '#components/MyListIndicator.tsx';
import Icon from '#components/Icon.tsx';
import NavMenu, { NavMenuHeader, NavSubMenu } from '#components/NavMenu.tsx';
import React, { type FC, type MouseEvent } from 'react';
import { useAtomValue } from 'jotai';
import { nextPreviousListAtom } from '#utils/searchList.ts';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
  hasGlobalPrivilege,
  type MyListResourceType
} from '@utrad-ical/circus-api-schema';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from './MainNav.module.css';
import searchStyles from './search/SearchPanel.module.css';

const presetIcon = (
  <Icon icon="material-bookmark-fill" className={searchStyles.bookmark} />
);

/** A link to a neighbor in the search results, or a disabled label */
const NeighborLink: FC<{
  kind: 'case' | 'pluginJob';
  id: string | undefined;
  children: React.ReactNode;
}> = props => {
  const { kind, id, children } = props;
  if (id === undefined)
    return <span className={styles.disabled}>{children}</span>;
  return kind === 'case' ? (
    <Link to="/case/$caseId" params={{ caseId: id }}>
      {children}
    </Link>
  ) : (
    <Link to="/plugin-job/$jobId" params={{ jobId: id }}>
      {children}
    </Link>
  );
};

const NextPreviousButtons: FC<{
  list: string[];
  current: string;
  kind: 'case' | 'pluginJob';
}> = props => {
  const { list, current, kind } = props;
  const currentPosition = list.indexOf(current);
  if (currentPosition < 0) return null;
  return (
    <li className={styles.nextPrevious}>
      <NeighborLink kind={kind} id={list[currentPosition - 1]}>
        <Icon icon="material-arrow_left_alt" />
        Prev
      </NeighborLink>
      <NeighborLink kind={kind} id={list[currentPosition + 1]}>
        Next
        <Icon icon="material-arrow_right_alt" />
      </NeighborLink>
    </li>
  );
};

const MyListMenuItems: FC<{
  resourceType: MyListResourceType;
  endPoint: string;
}> = props => {
  const { resourceType, endPoint } = props;
  const { myLists, sharedMyLists } = useLoginUser();
  const hasShared = sharedMyLists.some(
    l => l.sharedMyList.resourceType === resourceType
  );
  return (
    <>
      <NavSubMenu
        icon="material-folder_open"
        name="My List"
        link={`/browse/${endPoint}/mylist`}
      />
      {myLists
        .filter(l => l.resourceType === resourceType)
        .map(l => (
          <NavSubMenu
            key={l.myListId}
            nested
            icon={<MyListIndicator indicator={l.indicator} />}
            name={l.name}
            link={`/browse/${endPoint}/mylist/${l.myListId}`}
          />
        ))}
      {hasShared && (
        <NavSubMenu
          nested
          icon="material-groups"
          name="Shared"
          link={`/browse/${endPoint}/mylist/shared`}
        />
      )}
    </>
  );
};

const MainNav: FC<{}> = props => {
  const user = useLoginUser();
  const pathname = useLocation().pathname;
  let nextPreviousList = useAtomValue(nextPreviousListAtom);
  const navigate = useNavigate();

  if (!user) return null;
  const loginUserName = user.description;
  const isAdmin = user.globalPrivileges.indexOf('manageServer') > -1;
  const {
    caseSearchPresets = [],
    seriesSearchPresets = [],
    pluginJobSearchPresets = []
  } = user.preferences;

  const onLogout = async (ev: MouseEvent) => {
    ev.preventDefault();
    navigate({ to: '/' });
  };

  const currentCase = pathname.split('/').slice(-1)[0];

  if (nextPreviousList.every((list: string) => list !== currentCase)) {
    nextPreviousList = [];
  }

  const showNextPreviousCaseButton =
    pathname.indexOf('/case') === 0 && nextPreviousList.length > 0;
  const showNextPreviousPluginJobButton =
    pathname.indexOf('/plugin-job') === 0 && nextPreviousList.length > 0;

  return (
    <header className={styles.header}>
      <nav>
        <ul className={styles.menu}>
          <li className={styles.logo}>
            <Link to="/home">
              <Icon icon="circus-logo" />
            </Link>
          </li>
          <NavMenu name="Series" link="/browse/series">
            <NavSubMenu
              icon="material-search"
              name="Series Search"
              link="/browse/series"
            />
            {seriesSearchPresets.map(preset => (
              <NavSubMenu
                key={preset.name}
                nested
                icon={presetIcon}
                name={preset.name}
                link={`/browse/series/preset/${encodeURIComponent(
                  preset.name
                )}`}
              />
            ))}
            <MyListMenuItems resourceType="series" endPoint="series" />
            {user.writeDomains.length > 0 && (
              <NavSubMenu
                icon="circus-series-import"
                name="Series Import"
                link="/import-series"
              />
            )}
          </NavMenu>
          <NavMenu name="Case" link="/browse/case">
            {showNextPreviousCaseButton && (
              <NextPreviousButtons
                list={nextPreviousList}
                current={currentCase}
                kind="case"
              />
            )}
            <NavSubMenu
              icon="material-search"
              name="Case Search"
              link="/browse/case"
            />
            {caseSearchPresets.map(preset => (
              <NavSubMenu
                key={preset.name}
                nested
                icon={presetIcon}
                name={preset.name}
                link={`/browse/case/preset/${encodeURIComponent(preset.name)}`}
              />
            ))}
            <MyListMenuItems resourceType="clinicalCases" endPoint="case" />
            {/* <NavSubMenu icon="material-upload_2" name="Case Import" link="/import-case" /> */}
          </NavMenu>
          <NavMenu name="CAD" icon="circus-job" link="/browse/plugin-jobs">
            {showNextPreviousPluginJobButton && (
              <NextPreviousButtons
                list={nextPreviousList}
                current={currentCase}
                kind="pluginJob"
              />
            )}
            <NavSubMenu
              icon="material-search"
              name="Plugin Job Search"
              link="/browse/plugin-jobs"
            />
            {pluginJobSearchPresets.map(preset => (
              <NavSubMenu
                key={preset.name}
                nested
                icon={presetIcon}
                name={preset.name}
                link={`/browse/plugin-jobs/preset/${encodeURIComponent(
                  preset.name
                )}`}
              />
            ))}
            <MyListMenuItems resourceType="pluginJobs" endPoint="plugin-jobs" />
            <NavSubMenu
              icon="material-checklist"
              name="Show Job Queue"
              link="/plugin-job-queue"
            />
          </NavMenu>
          <NavMenu name="Tool">
            <NavSubMenu
              icon="material-search"
              name="Documentation"
              link="https://circus-project.net/"
              external
            />
            <NavSubMenu
              icon="circus-preference"
              name="Preference"
              link="/preference"
            />
            <NavSubMenu
              icon="material-key"
              name="Access Tokens"
              link="/tokens"
            />
          </NavMenu>
          {hasGlobalPrivilege(user.globalPrivileges, 'manageUsers') && (
            <NavMenu name="Administration" link="/admin">
              {isAdmin && (
                <>
                  <NavSubMenu
                    icon="material-grid_view"
                    name="Server Configuration"
                    link="/admin/general"
                  />
                  <NavSubMenu
                    icon="material-groups"
                    name="Groups"
                    link="/admin/group"
                  />
                </>
              )}
              <NavSubMenu
                icon="material-person"
                name="Users"
                link="/admin/user"
              />
              {isAdmin && (
                <>
                  <NavSubMenu
                    icon="material-admin_panel_settings"
                    name="Permissions"
                    link="/admin/permissions"
                  />
                  <NavMenuHeader>CIRCUS DB</NavMenuHeader>
                  <NavSubMenu
                    icon="material-school"
                    name="Projects"
                    link="/admin/project"
                  />
                  <NavMenuHeader>CIRCUS CS</NavMenuHeader>
                  <NavSubMenu
                    icon="material-dns"
                    name="Job Runners"
                    link="/admin/job-runners"
                  />
                  <NavSubMenu
                    icon="circus-app"
                    name="CAD Plug-ins"
                    link="/admin/plugins"
                  />
                  <NavSubMenu
                    icon="material-autorenew"
                    name="Auto Run"
                    link="/admin/auto-run"
                  />
                  <NavSubMenu
                    icon="material-pending_actions"
                    name="Job Queue"
                    link="/admin/plugin-job-queue"
                  />
                </>
              )}
            </NavMenu>
          )}
        </ul>
      </nav>
      <nav>
        <ul className={styles.menu}>
          <li className={styles.userInfo}>{loginUserName}</li>
          <NavMenu name="Logout" onClick={onLogout} />
        </ul>
      </nav>
    </header>
  );
};

export default MainNav;
