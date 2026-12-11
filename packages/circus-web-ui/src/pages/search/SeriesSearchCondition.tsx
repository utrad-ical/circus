import React, { type FC, useMemo } from 'react';
import { seriesUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import SearchPanel from './SearchPanel.tsx';

const SeriesSearchCondition: FC = () => {
  const { domains } = useLoginUser()!;
  const fields = useMemo(() => seriesUiFields(domains), [domains]);
  return <SearchPanel searchName="series" fields={fields} />;
};

export default SeriesSearchCondition;
