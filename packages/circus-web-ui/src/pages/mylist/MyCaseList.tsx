import type { CaseSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useParams } from '@tanstack/react-router';
import CaseSearchResultsView from '../search/CaseSearchResults.tsx';
import MyListPage from './MyListPage.tsx';

const MyCaseList: React.FC<{}> = props => {
  const { myListId } = useParams({
    from: '/app/browse/case/mylist/{-$myListId}'
  });

  return (
    <MyListPage<CaseSearchItem>
      title="My Case List"
      resourceType="clinicalCases"
      toUrl={myListId => `/browse/case/mylist/${myListId}`}
      listName="myCaseList"
      myListId={myListId}
      resultsView={CaseSearchResultsView}
    />
  );
};

export default MyCaseList;
