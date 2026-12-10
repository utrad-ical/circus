import React, { type FC } from 'react';
import { seriesUiFields } from '#utils/searchFields.ts';
import SearchPanel from './SearchPanel.tsx';

const SeriesSearchCondition: FC = () => (
  <SearchPanel searchName="series" fields={seriesUiFields} />
);

export default SeriesSearchCondition;
