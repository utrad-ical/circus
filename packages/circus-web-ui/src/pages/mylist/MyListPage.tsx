import type { MyListResourceType } from '@utrad-ical/circus-api-schema';
import { CurrentMyList } from '#components/MyListStar.tsx';
import { MyListFolder } from '#components/MyListIndicator.tsx';
import Alert from '#components/Alert.tsx';
import React, { type ComponentType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ListState, useSelection, useUrlList } from '#utils/searchList.ts';
import { listPages } from '#utils/searchPresets.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { myListQuery } from '../../queries.ts';
import styles from '../search/SearchResults.module.css';
import MyListHome from './MyListHome.tsx';

type Props<T> = {
  myListId: string | undefined;
  listName: 'mySeriesList' | 'myCaseList' | 'myPluginJobList';
  title: string;
  resourceType: MyListResourceType;
  toUrl: (myListId: string) => string;
  resultsView: ComponentType<{
    list: ListState<T>;
    refreshable?: boolean;
  }>;
};

const MyListPage = <T,>(props: Props<T>) => {
  const { myListId, title, toUrl, resourceType } = props;
  if (!myListId || myListId === 'shared')
    return (
      <MyListHome
        title={title}
        toUrl={toUrl}
        resourceType={resourceType}
        shared={myListId === 'shared'}
      />
    );
  return <ListContents key={myListId} {...props} myListId={myListId} />;
};

const ListContents = <T,>(props: Props<T> & { myListId: string }) => {
  const {
    myListId,
    listName,
    title,
    resourceType,
    toUrl,
    resultsView: ResultsView
  } = props;
  const { deselect } = useSelection(listName);
  const user = useLoginUser();
  const shared = user.sharedMyLists.find(
    l => l.sharedMyList.myListId === myListId
  );
  const owned = user.myLists.some(l => l.myListId === myListId);
  const { data: list, isError, isFetching } = useQuery(myListQuery(myListId));
  const { endPoint, defaultSort } = listPages[listName];
  const results = useUrlList<T>({
    listName,
    endPoint: `${endPoint}/${myListId}`,
    filter: {},
    defaultSort
  });
  if (isError || (list && list.resourceType !== resourceType))
    return (
      <Alert variant="danger">
        This list is unavailable or you do not have access.
      </Alert>
    );
  if (!list) return null;
  const hidden =
    results.data && !results.isFetching && !isFetching
      ? list.resourceIds.length - results.data.totalItems
      : 0;
  return (
    <div className={styles.page}>
      <h1>
        <MyListFolder indicator={list.indicator} />{' '}
        {owned ? (
          title
        ) : shared ? (
          <Link to={toUrl('shared')}>Shared</Link>
        ) : (
          'Public list'
        )}
        : {list.name}
      </h1>
      {shared && <p>Shared by {shared.owner} · Can edit items</p>}
      {!owned && !shared && <p>View only</p>}
      {hidden > 0 && (
        <Alert>
          {hidden === 1 ? '1 item is' : `${hidden} items are`} hidden. Some
          items may have been deleted or require additional permissions.
        </Alert>
      )}
      <CurrentMyList.Provider value={{ myListId, deselect }}>
        <ResultsView list={results} refreshable={false} />
      </CurrentMyList.Provider>
    </div>
  );
};

export default MyListPage;
