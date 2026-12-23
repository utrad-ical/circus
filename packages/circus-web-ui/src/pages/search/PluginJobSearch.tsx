import { pluginJobStatus } from '@utrad-ical/circus-api-schema';
import React, { type FC, useMemo } from 'react';
import PluginSelectorMultiple from '#components/PluginSelectorMultiple.tsx';
import type { UiField } from '#components/searchCondition/model.ts';
import { pluginJobUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import SearchPage from './SearchPage.tsx';
import PluginJobSearchResults from './PluginJobSearchResults.tsx';

const PluginJobSearch: FC = () => {
  const { accessiblePlugins } = useLoginUser();
  const plugins = useMemo(
    () =>
      accessiblePlugins
        .filter(p => p.roles.includes('readPlugin'))
        .map(p => p.plugin),
    [accessiblePlugins]
  );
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
    <SearchPage
      name="pluginJob"
      title="Plug-in Job Search"
      icon="circus-job"
      fields={fields}
      results={PluginJobSearchResults}
    />
  );
};

export default PluginJobSearch;
