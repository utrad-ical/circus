import type { MyListResourceType } from '@utrad-ical/circus-api-schema';
import { CurrentMyList } from '#components/MyListStar.tsx';
import { MyListFolder } from '#components/MyListIndicator.tsx';
import React from 'react';
import { type ListState, useSelection, useUrlList } from '#utils/searchList.ts';
import { listPages } from '#utils/searchPresets.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import styles from '../search/SearchResults.module.css';
import MyListHome from './MyListHome.tsx';

const MyListPage = <T,>(props: {
  myListId: string | undefined;
  listName: 'mySeriesList' | 'myCaseList' | 'myPluginJobList';
  title: string;
  resourceType: MyListResourceType;
  toUrl: (myListId: string) => string;
  resultsView: React.ComponentType<{
    list: ListState<T>;
    refreshable?: boolean;
  }>;
}) => {
  const {
    myListId,
    listName,
    title,
    resourceType,
    toUrl,
    resultsView: ResultsView
  } = props;
  const { deselect } = useSelection(listName);
  const user = useLoginUser()!;
  const list = user.myLists?.find(l => l.myListId === myListId);
  const { endPoint, defaultSort } = listPages[listName];
  const results = useUrlList<T>({
    listName,
    endPoint: `${endPoint}/${myListId}`,
    filter: myListId ? {} : undefined,
    defaultSort
  });

  if (!myListId) {
    return (
      <MyListHome title={title} toUrl={toUrl} resourceType={resourceType} />
    );
  }

  if (!list) return <div>Not found</div>;

  return (
    <div className={styles.page}>
      <h1>
        <MyListFolder indicator={list.indicator} /> {title}: {list.name}
      </h1>
      <CurrentMyList.Provider value={{ myListId, deselect }}>
        <ResultsView list={results} refreshable={false} />
      </CurrentMyList.Provider>
    </div>
  );
};

export default MyListPage;
