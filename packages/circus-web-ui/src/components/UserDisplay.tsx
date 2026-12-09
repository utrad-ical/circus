import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { userQuery } from '../queries.ts';

const UserDisplay: React.FC<{ userEmail: string }> = props => {
  const { userEmail } = props;
  const { data: user } = useQuery(userQuery(userEmail));
  if (!user) return <>...</>;
  return <span title={user.userEmail}>{user.description}</span>;
};

export default UserDisplay;
