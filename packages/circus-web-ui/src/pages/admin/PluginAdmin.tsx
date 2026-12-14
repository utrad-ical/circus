import EditorPage from './EditorPage.tsx';
import React, { type FC } from 'react';
import type { Plugin } from '@utrad-ical/circus-api-schema';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import IconEditor from './IconEditor.tsx';
import CopyToClipboardButton from '#components/CopyToClipboardButton.tsx';
import JsonEditor from './JsonEditor.tsx';
import * as et from '#components/editorTypes.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import Button from '#components/Button.tsx';
import DataGrid from '#components/DataGrid.tsx';
import Panel, { PanelHeader } from '#components/Panel.tsx';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery
} from '@tanstack/react-query';
import { api } from '#utils/api.ts';
import { allPluginsQuery, jobRunnersQuery } from '../../queries.ts';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';

const listColumns: DataGridColumnDefinition<Plugin>[] = [
  {
    key: 'pluginId',
    caption: 'Plug-in ID',
    renderer: ({ value: plugin }) => (
      <span title={plugin.pluginId}>
        {plugin.pluginId.substring(0, 12)}
        {/* Prevents the row click from opening the editor */}
        <span onClick={ev => ev.stopPropagation()}>
          <CopyToClipboardButton size="xsmall" string={plugin.pluginId} />
        </span>
      </span>
    )
  },
  {
    key: 'pluginName',
    caption: 'Plug-in Name',
    renderer: ({ value: plugin }) => (
      <span>
        <BodyPartIcon icon={plugin.icon} size="lg" />
        &ensp;
        {plugin.pluginName}
      </span>
    )
  },
  { key: 'version', caption: 'Version' },
  { key: 'description', caption: 'Description' }
];

// The ID and the type cannot be changed
const editorProperties: PropertyEditorProperties<Plugin> = [
  { key: 'pluginName', caption: 'Plug-in Name', editor: et.text() },
  { key: 'version', caption: 'Version', editor: et.text() },
  { key: 'icon', caption: 'Icon', editor: IconEditor },
  { key: 'displayStrategy', caption: 'Display Strategy', editor: JsonEditor }
];

const AvailablePlugins = () => {
  const { data: installed } = useSuspenseQuery(allPluginsQuery());
  const { data: runners } = useSuspenseQuery({
    ...jobRunnersQuery(),
    refetchInterval: 15000
  });
  const queryClient = useQueryClient();
  const register = useMutation({
    mutationFn: (pluginId: string) =>
      api('admin/plugins', { method: 'post', data: { pluginId } }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['admin/plugins'] })
  });
  const images = runners
    .filter(r => r.status === 'healthy')
    .flatMap(r => r.plugins);
  const known = new Set(installed.map(p => p.pluginId));
  const candidates = [
    ...new Map(images.map(p => [p.pluginId, p])).values()
  ].filter(p => !known.has(p.pluginId));
  if (!candidates.length) return null;
  return (
    <Panel collapsible>
      <PanelHeader>Available to register ({candidates.length})</PanelHeader>
      <DataGrid
        value={candidates}
        itemPrimaryKey="pluginId"
        columns={[
          { key: 'pluginName', caption: 'Plug-in Name' },
          { key: 'version', caption: 'Version' },
          {
            caption: 'Image ID',
            renderer: ({ value }) => (
              <code title={value.pluginId}>{value.pluginId.slice(0, 12)}</code>
            )
          },
          {
            renderer: ({ value }) => (
              <Button
                size="small"
                variant="primary"
                disabled={register.isPending}
                onClick={() => register.mutate(value.pluginId)}
              >
                Register
              </Button>
            )
          }
        ]}
      />
    </Panel>
  );
};

const PluginAdmin: FC = () => {
  return (
    <EditorPage
      title="CAD Plug-ins"
      icon="circus-app"
      resource={{ endPoint: 'admin/plugins', primaryKey: 'pluginId' }}
      editorProperties={editorProperties}
      listColumns={listColumns}
      makeEmptyItem={() => ({})}
      targetName={item => `${item.pluginName} v${item.version}`}
      enableNewItem={false}
    >
      <AvailablePlugins />
    </EditorPage>
  );
};

export default PluginAdmin;
