import type { PluginJobSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useParams } from '@tanstack/react-router';
import PluginJobSearchResults from '../search/PluginJobSearchResults.tsx';
import MyListPage from './MyListPage.tsx';

const MyPluginJobList: React.FC<{}> = props => {
  const { myListId } = useParams({
    from: '/app/browse/plugin-jobs/mylist/{-$myListId}'
  });

  return (
    <MyListPage<PluginJobSearchItem>
      title="My Plug-in Job List"
      resourceType="pluginJobs"
      toUrl={myListId => `/browse/plugin-jobs/mylist/${myListId}`}
      listName="myPluginJobList"
      myListId={myListId}
      resultsView={PluginJobSearchResults}
    />
  );
};

export default MyPluginJobList;
