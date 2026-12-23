import React from 'react';
import { autoRunnerUser, type PluginJob } from '@utrad-ical/circus-api-schema';
import { useQuery } from '@tanstack/react-query';
import { userQuery } from '../queries.ts';

const UserDisplay = (props: Pick<PluginJob, 'userEmail' | 'autoRun'>) => {
  const { userEmail, autoRun } = props;
  const { data: user } = useQuery({
    ...userQuery(userEmail),
    enabled: userEmail !== autoRunnerUser
  });
  if (userEmail === autoRunnerUser)
    return <>Auto Runner{autoRun && ' · ' + autoRun.ruleName}</>;
  if (!user) return <>...</>;
  return <span title={user.userEmail}>{user.description}</span>;
};

export default UserDisplay;
