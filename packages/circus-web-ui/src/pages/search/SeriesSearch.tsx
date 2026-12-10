import type { Series } from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useUrlList } from '#utils/searchList.ts';
import { searchPages } from '#utils/searchPresets.ts';
import useSearchCondition from '#pages/search/useSearchCondition.ts';
import SeriesSearchCondition from './SeriesSearchCondition.tsx';
import SeriesSearchResults from './SeriesSearchResults.tsx';
import Icon from '#components/Icon.tsx';

const SeriesSearch: React.FC<{}> = props => {
  const { filter, preset } = useSearchCondition('series');
  const { endPoint, defaultSort } = searchPages.series;
  const list = useUrlList<Series>({
    listName: 'series',
    endPoint,
    filter,
    defaultSort,
    searchName: 'series',
    preset
  });
  return (
    <div>
      <h1>
        <Icon icon="circus-series" /> Series Search
      </h1>
      <SeriesSearchCondition />
      <SeriesSearchResults list={list} />
    </div>
  );
};

export default SeriesSearch;
