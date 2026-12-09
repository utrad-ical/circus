import type { Plugin } from '@utrad-ical/circus-api-schema';
import { pluginJobStatus } from '@utrad-ical/circus-api-schema';
import { pluginJobSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import { useQuery } from '@tanstack/react-query';
import React, { type FC, useMemo } from 'react';
import PluginSelectorMultiple from '#components/PluginSelectorMultiple.tsx';
import type { UiField } from '#components/searchCondition/model.ts';
import { pluginJobUiFields } from '#utils/searchFields.ts';
import { pluginsQuery } from '../../queries.ts';
import SearchPanel from './SearchPanel.tsx';

const noPlugins: Plugin[] = [];

const PluginJobSearchCondition: FC = () => {
  const { data: plugins = noPlugins } = useQuery(pluginsQuery());
  const fields = useMemo(() => {
    const selector: UiField['selector'] = props => (
      <PluginSelectorMultiple
        plugins={plugins.map(p => ({ pluginId: p.pluginId, plugin: p }))}
        {...props}
      />
    );
    return pluginJobUiFields(
      Object.fromEntries(
        plugins.map(p => [p.pluginId, `${p.pluginName} v.${p.version}`])
      ),
      selector,
      pluginJobStatus.options
    );
  }, [plugins]);
  return (
    <SearchPanel
      searchName="pluginJob"
      resource={{ endPoint: 'plugin-jobs', primaryKey: 'jobId' }}
      defaultSort='{"createdAt":-1}'
      fields={fields}
      schemaFields={pluginJobSearchFields}
    />
  );
};

export default PluginJobSearchCondition;
