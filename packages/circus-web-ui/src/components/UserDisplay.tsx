import React from 'react';
import { autoRunUser, type PluginJob } from '@utrad-ical/circus-api-schema';
import { useQuery } from '@tanstack/react-query';
import { userQuery } from '../queries.ts';

const UserDisplay = (props: Pick<PluginJob, 'userEmail' | 'autoRun'>) => {
  const { userEmail, autoRun } = props;
  const { data: user } = useQuery({
    ...userQuery(userEmail),
    enabled: userEmail !== autoRunUser
  });
  if (userEmail === autoRunUser)
    return <>Auto Run{autoRun && ' · ' + autoRun.ruleName}</>;
  if (!user) return <>...</>;
  return <span title={user.userEmail}>{user.description}</span>;
};

export default UserDisplay;
