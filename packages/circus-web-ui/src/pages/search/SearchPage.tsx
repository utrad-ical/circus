import React, { type FC } from 'react';
import Icon from '#components/Icon.tsx';
import type { UiFields } from '#components/searchCondition/model.ts';
import { type ListState, useSearchList } from '#utils/searchList.ts';
import type { PresetSearchName } from '#utils/searchPresets.ts';
import SearchPanel from './SearchPanel.tsx';
import styles from './SearchResults.module.css';

const SearchPage = <Item,>(props: {
  name: PresetSearchName;
  title: string;
  icon: string;
  fields: UiFields;
  results: FC<{ list: ListState<Item> }>;
}) => {
  const { name, title, icon, fields, results: Results } = props;
  const { condition, list } = useSearchList<Item>(name);
  return (
    <div className={styles.page}>
      <h1>
        <Icon icon={icon} /> {title}
      </h1>
      <SearchPanel condition={condition} fields={fields} />
      <Results list={list} />
    </div>
  );
};

export default SearchPage;
