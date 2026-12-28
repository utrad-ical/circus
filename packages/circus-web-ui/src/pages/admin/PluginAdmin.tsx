import { PluginPermissions } from './PermissionLinks.tsx';
import EditorPage from './EditorPage.tsx';
import React, { createContext, useContext } from 'react';
import { Link } from '@tanstack/react-router';
import type { Plugin } from '@utrad-ical/circus-api-schema';
import {
  isRunnerReady,
  type JobRunners
} from '@utrad-ical/circus-api-schema/job-manager';
import { ActionPopover, PopoverPanel } from '#components/ActionPopover.tsx';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Icon from '#components/Icon.tsx';
import RunnerHealthBadge from './RunnerHealthBadge.tsx';
import styles from './PluginAdmin.module.css';
import IconEditor from './IconEditor.tsx';
import PluginInputsEditor from './PluginInputsEditor.tsx';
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
import { ApiHttpError } from '#utils/apiHttpError.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import { allPluginsQuery, jobRunnersQuery } from '../../queries.ts';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';

const pluginIdColumn = {
  key: 'pluginId' as const,
  caption: 'Plug-in ID',
  renderer: ({ value: { pluginId } }: { value: { pluginId: string } }) => (
    <span title={pluginId}>
      {pluginId.slice(0, 12)}
      <CopyToClipboardButton size="xsmall" string={pluginId} />
    </span>
  )
};

const pluginErrors = [404, 409, 422, 503];
const usePluginError = () => {
  const notify = useShowMessage();
  return (error: Error) => {
    if (
      !(error instanceof ApiHttpError) ||
      !pluginErrors.includes(error.response.status)
    )
      return;
    const data = error.response.data as { error?: unknown } | null;
    notify(
      typeof data?.error === 'string' ? data.error : apiErrorMessage(error),
      'danger'
    );
  };
};

const RefreshDisplays = (props: { plugin: Plugin }) => {
  const { plugin } = props;
  const notify = useShowMessage();
  const refresh = useMutation({
    mutationFn: () =>
      api('admin/plugins/' + plugin.pluginId + '/displays', {
        method: 'POST',
        data: {},
        handleErrors: pluginErrors
      }),
    onError: usePluginError(),
    onSuccess: () =>
      notify('Custom displays refreshed. Reload any open results pages.')
  });
  if (!plugin.displayStrategy.some(d => d.type?.startsWith('@'))) return null;
  return (
    <Button
      size="xsmall"
      variant="link"
      title="Refresh displays"
      aria-label="Refresh displays"
      disabled={refresh.isPending}
      icon="material-autorenew"
      onClick={() => refresh.mutate()}
    />
  );
};

const RunnersContext = createContext<JobRunners>([]);

const PluginRunners = (props: { plugin: Plugin }) => {
  const { plugin } = props;
  const runners = useContext(RunnersContext);
  const matches = runners.flatMap(({ id, status, plugins }) => {
    const image = plugins.find(p => p.pluginId === plugin.pluginId);
    return image ? [{ id, status, enabled: image.enabled }] : [];
  });
  const available = matches.some(
    ({ status, enabled }) => enabled && isRunnerReady(status)
  );
  const count = `${matches.length} ${matches.length === 1 ? 'runner' : 'runners'}`;
  const heading = `${plugin.pluginName} v${plugin.version}`;
  const warning = 'No runner is ready to run this plug-in.';
  return (
    <ActionPopover
      size="xsmall"
      variant="link"
      align="end"
      popupLabel={`Job runners for ${heading}`}
      buttonTitle={available ? undefined : warning}
      aria-label={available ? count : `${count}. ${warning}`}
      title={
        <>
          {available ? (
            <Icon icon="material-dns" />
          ) : (
            <Icon icon="material-warning" className={styles.warning} />
          )}
          {count}
        </>
      }
    >
      <PopoverPanel heading={heading} icon="material-dns">
        {matches.length === 0 && <p>No known runners for this plug-in.</p>}
        {matches.map(({ id, status, enabled }) => (
          <div key={id} className={styles.runner}>
            <div>
              <strong>{id}</strong>
              <small>
                {enabled ? 'Enabled' : 'Disabled'}
                {!isRunnerReady(status) && ' · Last known configuration'}
              </small>
            </div>
            <RunnerHealthBadge status={status} />
          </div>
        ))}
        <Link to="/admin/job-runners">
          Job Runners <Icon icon="material-chevron_right" />
        </Link>
      </PopoverPanel>
    </ActionPopover>
  );
};

const PluginActions = (props: { value: Plugin }) => {
  const { value } = props;
  return (
    <>
      <CopyToClipboardButton size="xsmall" string={value.pluginId} />
      <RefreshDisplays plugin={value} />
      <div className={styles.actions}>
        <PluginRunners plugin={value} />
        <PluginPermissions value={value} />
      </div>
    </>
  );
};

const listColumns: DataGridColumnDefinition<Plugin>[] = [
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
  { key: 'description', caption: 'Description' },
  {
    key: 'pluginId',
    caption: 'Plug-in ID',
    width: 'max-content',
    renderer: ({ value }) => (
      <span title={value.pluginId}>{value.pluginId.slice(0, 12)}</span>
    )
  }
];

// The ID and the type cannot be changed
const editorProperties = [
  { key: 'pluginName', caption: 'Plug-in Name', editor: et.text() },
  { key: 'version', caption: 'Version', editor: et.text() },
  { key: 'icon', caption: 'Icon', editor: IconEditor },
  { key: 'inputs', caption: 'Inputs', editor: PluginInputsEditor },
  { key: 'displayStrategy', caption: 'Display Strategy', editor: JsonEditor }
] satisfies PropertyEditorProperties<Plugin>;

const AvailablePlugins = () => {
  const { data: installed } = useSuspenseQuery(allPluginsQuery());
  const runners = useContext(RunnersContext);
  const queryClient = useQueryClient();
  const register = useMutation({
    mutationFn: (pluginId: string) =>
      api('admin/plugins', {
        method: 'post',
        data: { pluginId },
        handleErrors: pluginErrors
      }),
    onError: usePluginError(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['admin/plugins'] })
  });
  const images = runners
    .filter(r => isRunnerReady(r.status))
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
          pluginIdColumn,
          { key: 'pluginName', caption: 'Plug-in Name' },
          { key: 'version', caption: 'Version' },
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

const PluginAdmin = () => {
  const { data: runners } = useSuspenseQuery({
    ...jobRunnersQuery(),
    refetchInterval: 15000
  });
  return (
    <RunnersContext.Provider value={runners}>
      <EditorPage
        title="CAD Plug-ins"
        icon="circus-app"
        resource={{ endPoint: 'admin/plugins', primaryKey: 'pluginId' }}
        editorProperties={editorProperties}
        listColumns={listColumns}
        listActions={PluginActions}
        makeEmptyItem={() => ({})}
        targetName={item => `${item.pluginName} v${item.version}`}
        enableNewItem={false}
      >
        <AvailablePlugins />
      </EditorPage>
    </RunnersContext.Provider>
  );
};

export default PluginAdmin;
