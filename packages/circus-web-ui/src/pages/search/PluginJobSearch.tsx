import type { PluginJobSearchItem } from '@utrad-ical/circus-api-schema';
import React from 'react';
import styles from './SearchResults.module.css';
import { useUrlList } from '#utils/searchList.ts';
import { searchPages } from '#utils/searchPresets.ts';
import useSearchCondition from '#pages/search/useSearchCondition.ts';
import PluginJobSearchResults from './PluginJobSearchResults.tsx';
import PluginJobSearchCondition from './PluginJobSearchCondition.tsx';
import Icon from '#components/Icon.tsx';

const PluginSearch = () => {
  const { filter, preset } = useSearchCondition('pluginJob');
  const { endPoint, defaultSort } = searchPages.pluginJob;
  const list = useUrlList<PluginJobSearchItem>({
    listName: 'pluginJob',
    endPoint,
    filter,
    defaultSort,
    searchName: 'pluginJob',
    preset
  });
  return (
    <div className={styles.page}>
      <h1>
        <Icon icon="circus-job" /> Plug-in Job Search
      </h1>
      <PluginJobSearchCondition />
      <PluginJobSearchResults list={list} />
    </div>
  );
};

export default PluginSearch;
