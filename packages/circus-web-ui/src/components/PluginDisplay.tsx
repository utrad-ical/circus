import React from 'react';
import { useQuery } from '@tanstack/react-query';
import IconDisplay from './IconDisplay.tsx';
import { pluginQuery } from '../queries.ts';

const PluginDisplay: React.FC<{
  pluginId: string;
  size?: string;
}> = props => {
  const { pluginId, size } = props;
  const { data: plugin } = useQuery(pluginQuery(pluginId));
  if (!plugin) return null;

  const title = `${plugin.pluginName} v${plugin.version}`;
  return (
    <IconDisplay
      title={title}
      icon={plugin.icon}
      toolTip={plugin.description}
      size={size}
    />
  );
};

export default PluginDisplay;
