import type { SeriesSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import styles from './SearchResults.module.css';
import { useUrlList } from '#utils/searchList.ts';
import { searchPages } from '#utils/searchPresets.ts';
import useSearchCondition from '#pages/search/useSearchCondition.ts';
import SeriesSearchCondition from './SeriesSearchCondition.tsx';
import SeriesSearchResults from './SeriesSearchResults.tsx';
import Icon from '#components/Icon.tsx';

const SeriesSearch = () => {
  const { filter, preset } = useSearchCondition('series');
  const { endPoint, defaultSort } = searchPages.series;
  const list = useUrlList<SeriesSearchItem>({
    listName: 'series',
    endPoint,
    filter,
    defaultSort,
    searchName: 'series',
    preset
  });
  return (
    <div className={styles.page}>
      <h1>
        <Icon icon="circus-series" /> Series Search
      </h1>
      <SeriesSearchCondition />
      <SeriesSearchResults list={list} />
    </div>
  );
};

export default SeriesSearch;
