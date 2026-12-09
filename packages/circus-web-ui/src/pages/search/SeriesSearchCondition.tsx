import { seriesSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import React, { type FC } from 'react';
import { seriesUiFields } from '#utils/searchFields.ts';
import SearchPanel from './SearchPanel.tsx';

const SeriesSearchCondition: FC = () => (
  <SearchPanel
    searchName="series"
    resource={{ endPoint: 'series', primaryKey: 'seriesUid' }}
    defaultSort='{"createdAt":-1}'
    fields={seriesUiFields}
    schemaFields={seriesSearchFields}
  />
);

export default SeriesSearchCondition;
