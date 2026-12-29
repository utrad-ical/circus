import React, { useState } from 'react';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery
} from '@tanstack/react-query';
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router';
import type { PermissionsUpdate, Plugin } from '@utrad-ical/circus-api-schema';
import Alert from '#components/Alert.tsx';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Button from '#components/Button.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import Select from '#components/Select.tsx';
import Tabs, { Tab } from '#components/Tabs.tsx';
import { api } from '#utils/api.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import {
  allGroupsQuery,
  allPluginsQuery,
  allProjectsQuery,
  domainsQuery
} from '../../queries.ts';
import AdminContainer from './AdminContainer.tsx';
import PermissionGrid from './PermissionGrid.tsx';
import {
  changesFor,
  copyPlugin,
  groupTarget,
  makeMatrix,
  pluginTarget,
  projectTarget,
  type Axis,
  type Matrix,
  type Target
} from './permissions.ts';
import styles from './PermissionsAdmin.module.css';

const axes = {
  group: 'Group',
  domain: 'Domain',
  project: 'Project',
  plugin: 'Plug-in'
};

const TargetName = (
  props: Pick<Target, 'icon'> & { caption: string; domain: boolean }
) => {
  const { caption, icon, domain } = props;
  return (
    <span className={styles.name}>
      {icon ? (
        <BodyPartIcon icon={icon} />
      ) : (
        <Icon icon={domain ? 'circus-series' : 'material-groups'} />
      )}
      {caption}
    </span>
  );
};

const CopyFrom = (props: {
  plugins: Plugin[];
  target: Plugin;
  onCopy: (id: string) => void;
}) => {
  const { plugins, target, onCopy } = props;
  const others = plugins.filter(p => p.pluginId !== target.pluginId);
  const same = others.filter(p => p.pluginName === target.pluginName);
  const rest = others.filter(p => p.pluginName !== target.pluginName);
  const item = (p: Plugin) => (
    <MenuItem key={p.pluginId} eventKey={p.pluginId}>
      <BodyPartIcon icon={p.icon} />
      {pluginTarget(p).name}
    </MenuItem>
  );
  if (!others.length) return null;
  return (
    <DropdownButton
      title={
        <>
          <Icon icon="material-content_copy" />
          Copy from
        </>
      }
      onSelect={onCopy}
      align="end"
    >
      <MenuItem header>Replace permissions for all groups</MenuItem>
      {same.map(item)}
      {same.length > 0 && rest.length > 0 && <MenuItem divider />}
      {rest.map(item)}
    </DropdownButton>
  );
};

const Editor = (props: {
  by: Axis;
  target: Target;
  targets: Target[];
  matrices: Matrix[];
  plugins: Plugin[];
  onSelect: (id: string) => void;
}) => {
  const { by, target, targets, matrices, plugins, onSelect } = props;
  const [draft, setDraft] = useState<{
    matrices: Matrix[];
    updates: ReturnType<typeof changesFor>;
  }>();
  const current = draft?.matrices ?? matrices;
  const count = draft?.updates.count ?? 0;
  const queryClient = useQueryClient();
  const loginManager = useLoginManager();
  const notify = useShowMessage();
  const save = useMutation({
    mutationFn: (data: PermissionsUpdate) =>
      api('admin/permissions', { method: 'PATCH', data, handleErrors: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin/groups'] });
      setDraft(undefined);
      loginManager.refreshUserInfo(true);
      notify('Permissions saved.');
    }
  });
  const reset = () => {
    save.reset();
    setDraft(undefined);
  };
  useBlocker({
    disabled: !count,
    enableBeforeUnload: () => count > 0,
    shouldBlockFn: () => {
      if (
        save.isPending ||
        !window.confirm('Discard unsaved permission changes?')
      )
        return true;
      // Navigating to the default view may keep the same editor mounted.
      reset();
      return false;
    }
  });
  const update = (next: Matrix) => {
    const edited = current.map(m => (m.kind === next.kind ? next : m));
    const updates = changesFor(edited);
    if (save.isError) save.reset();
    setDraft(updates.count ? { matrices: edited, updates } : undefined);
  };
  const error = save.error;
  const message =
    error instanceof ApiHttpError &&
    (error.response.data as { error?: string })?.error;

  return (
    <>
      <div className={styles.toolbar}>
        <Select
          block
          className={styles.target}
          value={target.id}
          options={Object.fromEntries(
            targets.map(t => [
              t.id,
              { caption: t.name, icon: t.icon, domain: by === 'domain' }
            ])
          )}
          renderer={TargetName}
          disabled={save.isPending}
          onChange={id => {
            if (id !== target.id) onSelect(id);
          }}
        />
        {by === 'plugin' && !save.isPending && (
          <CopyFrom
            target={plugins.find(p => p.pluginId === target.id)!}
            plugins={plugins}
            onCopy={id => update(copyPlugin(current[0], id))}
          />
        )}
        <span className={styles.spacer} />
        <span role="status" className={styles.status}>
          {count > 0 && `${count} change${count === 1 ? '' : 's'}`}
        </span>
        <Button disabled={!count || save.isPending} onClick={reset}>
          Reset
        </Button>
        <Button
          variant="primary"
          icon="material-check"
          disabled={!count || save.isPending}
          onClick={() => draft && save.mutate({ groups: draft.updates.groups })}
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      {error && (
        <Alert variant="danger">{message || apiErrorMessage(error)}</Alert>
      )}
      <div className={styles.hint}>
        <span>
          Clearing Read removes all other permissions in that row.
          {(by === 'group' || by === 'domain') && ' Delete requires Write.'}
          {(by === 'group' || by === 'project') &&
            ' Moderate requires Edit and allows creating and deleting cases and changing their series.'}
        </span>
        <span className={styles.legend}>
          <span data-change="Granted">Granted</span>
          <span data-change="Removed">Removed</span>
        </span>
      </div>
      <fieldset disabled={save.isPending}>
        {current.map(matrix => (
          <PermissionGrid
            key={matrix.kind}
            matrix={matrix}
            byGroup={by === 'group'}
            onChange={update}
          />
        ))}
      </fieldset>
    </>
  );
};

const PermissionsAdmin = () => {
  const { by = 'group', id } = useSearch({ from: '/app/admin/permissions' });
  const navigate = useNavigate();
  const { data: groups } = useSuspenseQuery(allGroupsQuery());
  const { data: domains } = useSuspenseQuery(domainsQuery());
  const { data: installed } = useSuspenseQuery(allPluginsQuery());
  const plugins = [...installed].sort(
    (a, b) =>
      a.pluginName.localeCompare(b.pluginName) ||
      b.version.localeCompare(a.version, undefined, { numeric: true })
  );
  const { data: projects } = useSuspenseQuery(allProjectsQuery());
  const targets = {
    group: groups.map(groupTarget),
    domain: domains.map(name => ({ id: name, name })),
    plugin: plugins.map(pluginTarget),
    project: projects
      .map(projectTarget)
      .sort((a, b) => a.name.localeCompare(b.name))
  };
  const target =
    id === undefined ? targets[by][0] : targets[by].find(t => t.id === id);
  const select = (axis: Axis, targetId = targets[axis][0]?.id) =>
    navigate({ to: '/admin/permissions', search: { by: axis, id: targetId } });
  const selectedGroups =
    by === 'group'
      ? groups.filter(g => String(g.groupId) === target?.id)
      : groups;
  const matrices: Matrix[] = [];
  if (target) {
    for (const kind of ['domain', 'project', 'plugin'] as const) {
      if (by === 'group' || by === kind)
        matrices.push(
          makeMatrix(
            kind,
            selectedGroups,
            by === 'group' ? targets[kind] : [target]
          )
        );
    }
  }
  return (
    <AdminContainer
      title="Permissions"
      icon="material-admin_panel_settings"
      className={styles.page}
    >
      <Tabs activeKey={by} onSelect={key => select(key as Axis)}>
        {(Object.keys(axes) as Axis[]).map(axis => (
          <Tab key={axis} eventKey={axis} title={`By ${axes[axis]}`}>
            {target ? (
              <Editor
                key={by + target.id}
                by={by}
                target={target}
                targets={targets[by]}
                matrices={matrices}
                plugins={plugins}
                onSelect={id => select(by, id)}
              />
            ) : (
              <Alert>
                {id === undefined
                  ? `No ${axes[by].toLowerCase()}s available.`
                  : `${axes[by]} not found.`}{' '}
                {targets[by].length > 0 && (
                  <Button variant="link" onClick={() => select(by)}>
                    Show first {axes[by].toLowerCase()}
                  </Button>
                )}
              </Alert>
            )}
          </Tab>
        ))}
      </Tabs>
    </AdminContainer>
  );
};
export default PermissionsAdmin;
