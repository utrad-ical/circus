import { hasGlobalPrivilege } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import React, { type ReactNode } from 'react';
import Icon from '#components/Icon.tsx';
import useLoginUser from '#utils/useLoginUser.ts';

const AdminContainer: React.FC<{
  title: ReactNode;
  icon: string;
  className?: string;
  requiredPrivilege?: 'manageServer' | 'manageUsers';
  children?: ReactNode;
}> = props => {
  const { title, icon, className, requiredPrivilege = 'manageServer' } = props;

  const user = useLoginUser();
  if (!user || !hasGlobalPrivilege(user.globalPrivileges, requiredPrivilege)) {
    return (
      <Alert variant="danger">
        You do not have access to this administration page.
      </Alert>
    );
  }

  return (
    <div className={className}>
      <h1>
        <Icon icon={icon} />
        &ensp;
        {title}
      </h1>
      {props.children}
    </div>
  );
};

export default AdminContainer;
