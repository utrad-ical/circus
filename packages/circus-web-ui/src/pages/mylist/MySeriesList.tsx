import type { SeriesSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useParams } from '@tanstack/react-router';
import SeriesSearchResultsView from '../search/SeriesSearchResults.tsx';
import MyListPage from './MyListPage.tsx';

const MyCaseList: React.FC<{}> = props => {
  const { myListId } = useParams({
    from: '/app/browse/series/mylist/{-$myListId}'
  });

  return (
    <MyListPage<SeriesSearchItem>
      title="My Series List"
      resourceType="series"
      toUrl={myListId => `/browse/series/mylist/${myListId}`}
      listName="mySeriesList"
      myListId={myListId}
      resultsView={SeriesSearchResultsView}
    />
  );
};

export default MyCaseList;
