import React, { useMemo } from 'react';
import { useParams } from '@tanstack/react-router';
import type { SearchResource } from '#store/searches.ts';
import CaseSearchResultsView from '../search/CaseSearchResults.tsx';
import MyListPage from './MyListPage.tsx';

const MyCaseList: React.FC<{}> = props => {
  const { myListId } = useParams({
    from: '/app/browse/case/mylist/{-$myListId}'
  });

  const resource = useMemo<SearchResource>(
    () => ({
      endPoint: `cases/list/${myListId}`,
      resourceType: 'cases',
      primaryKey: 'caseId'
    }),
    [myListId]
  );

  return (
    <MyListPage
      title="My Case List"
      resource={resource}
      resourceType="clinicalCases"
      toUrl={myListId => `/browse/case/mylist/${myListId}`}
      searchName="myCaseList"
      myListId={myListId}
      resultsView={CaseSearchResultsView}
    />
  );
};

export default MyCaseList;
