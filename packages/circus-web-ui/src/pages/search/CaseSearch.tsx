import type { CaseSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import { useUrlList } from '#utils/searchList.ts';
import { searchPages } from '#utils/searchPresets.ts';
import useSearchCondition from '#pages/search/useSearchCondition.ts';
import CaseSearchResults from '#pages/search/CaseSearchResults.tsx';
import CaseSearchCondition from '#pages/search/CaseSearchCondition.tsx';
import Icon from '#components/Icon.tsx';

const CaseSearch: React.FC<{}> = props => {
  const { filter, preset } = useSearchCondition('case');
  const { endPoint, defaultSort } = searchPages.case;
  const list = useUrlList<CaseSearchItem>({
    listName: 'case',
    endPoint,
    filter,
    defaultSort,
    searchName: 'case',
    preset
  });
  return (
    <div>
      <h1>
        <Icon icon="circus-case" /> Case Search
      </h1>
      <CaseSearchCondition />
      <CaseSearchResults list={list} />
    </div>
  );
};

export default CaseSearch;
