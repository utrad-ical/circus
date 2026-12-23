import React, { type FC, useMemo } from 'react';
import { seriesUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import SearchPage from './SearchPage.tsx';
import SeriesSearchResults from './SeriesSearchResults.tsx';

const SeriesSearch: FC = () => {
  const { domains } = useLoginUser();
  const fields = useMemo(() => seriesUiFields(domains), [domains]);
  return (
    <SearchPage
      name="series"
      title="Series Search"
      icon="circus-series"
      fields={fields}
      results={SeriesSearchResults}
    />
  );
};

export default SeriesSearch;
