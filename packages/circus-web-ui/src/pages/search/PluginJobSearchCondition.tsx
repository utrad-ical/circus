import { pluginJobStatus } from '@utrad-ical/circus-api-schema';
import React, { type FC, useMemo } from 'react';
import PluginSelectorMultiple from '#components/PluginSelectorMultiple.tsx';
import type { UiField } from '#components/searchCondition/model.ts';
import { pluginJobUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import SearchPanel from './SearchPanel.tsx';

const PluginJobSearchCondition: FC = () => {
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
  return <SearchPanel searchName="pluginJob" fields={fields} />;
};

export default PluginJobSearchCondition;
