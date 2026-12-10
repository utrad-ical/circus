import type { Plugin } from '@utrad-ical/circus-api-schema';
import React from 'react';
import u from '#components/utilities.module.css';
import IconDisplay from './IconDisplay.tsx';

/**
 * Shows a plug-in; its ID if the plug-in is not available.
 */
const PluginDisplay: React.FC<{
  plugin: Plugin | undefined;
  pluginId: string;
  size?: string;
}> = props => {
  const { plugin, pluginId, size } = props;
  if (!plugin) return <span className={u.muted}>{pluginId}</span>;
  return (
    <IconDisplay
      title={`${plugin.pluginName} v${plugin.version}`}
      icon={plugin.icon}
      toolTip={plugin.description}
      size={size}
    />
  );
};

export default PluginDisplay;
