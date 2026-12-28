import React, { useMemo, useState } from 'react';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery
} from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { confirm } from '#components/dialogs.tsx';
import {
  autoRuleCreate,
  autoRunRetryLimit,
  autoRunSettings,
  unrestrictedTime,
  inputFields,
  inputFilterAt,
  seriesCountError,
  type AutoRule,
  type AutoRuleCreate,
  type AutoRunSettings,
  type AutoRunPreview,
  type AutoRunView,
  type Plugin
} from '@utrad-ical/circus-api-schema';
import {
  parseSearchQuery,
  printSearchQuery
} from '@utrad-ical/circus-api-schema/searchQuery';
import classnames from 'classnames';
import table from '#components/table.module.css';
import Panel, {
  PanelHeader,
  PanelBody,
  PanelFooter
} from '#components/Panel.tsx';
import u from '#components/utilities.module.css';
import { ActionPopover, ConfirmPanel } from '#components/ActionPopover.tsx';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import Badge from '#components/Badge.tsx';
import BodyPartIcon from '#components/BodyPartIcon.tsx';
import Icon from '#components/Icon.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import PropertyEditor, {
  type PropertyEditorProperties
} from '#components/PropertyEditor.tsx';
import * as et from '#components/editorTypes.tsx';
import { EditorList, EditorPanel } from './EditorPage.tsx';
import NumberInput from '#components/NumberInput.tsx';
import { switchEditor } from '#components/Switch.tsx';
import { selectEditor } from '#components/Select.tsx';
import SearchConditionBar, {
  SearchFrame
} from '#components/searchCondition/SearchConditionBar.tsx';
import { api } from '#utils/api.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import {
  allPluginsQuery,
  autoRunQuery,
  autoRunRulesQuery,
  domainsQuery
} from '../../queries.ts';
import { PriorityPicker, priorityLabel } from '../JobControls.tsx';
import AdminContainer from './AdminContainer.tsx';
import ExecutableTimeEditor from './ExecutableTimeEditor.tsx';
import { inputUiFields } from './PluginInputsEditor.tsx';
import styles from './AutoRunAdmin.module.css';

const endpoint = 'admin/auto-run';
const message = (error: Error) =>
  (error instanceof ApiHttpError &&
    (error.response.data as { error?: string })?.error) ||
  apiErrorMessage(error);

const Preview = (props: { result: AutoRunPreview }) => {
  const {
    result: { matched, eligible, reasons, samples }
  } = props;
  return (
    <section className={styles.preview}>
      <strong>
        {eligible} eligible / {matched} matching target series
      </strong>
      <div className={styles.row}>
        {Object.entries(reasons).map(([reason, count]) => (
          <span key={reason}>
            {reason} ({count})
          </span>
        ))}
      </div>
      {samples.length > 0 && (
        <table
          className={classnames(table.table, table.condensed, table.hover)}
        >
          <caption>Up to 20 recent matches in your domains</caption>
          <thead>
            <tr>
              <th>Series description</th>
              <th>Series UID</th>
              <th>Registration</th>
            </tr>
          </thead>
          <tbody>
            {samples.map(s => (
              <tr key={s.seriesUid}>
                <td>{s.seriesDescription || '—'}</td>
                <td>{s.seriesUid}</td>
                <td>{s.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};

const CadName = (props: { plugin: Plugin }) => {
  const { plugin } = props;
  return (
    <span>
      <BodyPartIcon icon={plugin.icon} /> {plugin.pluginName} v{plugin.version}
    </span>
  );
};

const isDisabled = (rule: AutoRule) => !rule.enabled;

const ruleColumns = (
  plugins: Plugin[]
): DataGridColumnDefinition<AutoRule>[] => [
  {
    caption: 'Rule Name',
    renderer: ({ value }) => (
      <>
        {value.name} {isDisabled(value) && <Badge>Disabled</Badge>}
      </>
    )
  },
  {
    caption: 'CAD',
    renderer: ({ value }) => {
      const plugin = plugins.find(p => p.pluginId === value.pluginId);
      return plugin ? <CadName plugin={plugin} /> : <>Unknown plug-in</>;
    }
  },
  { caption: 'Series', renderer: ({ value }) => <>{value.filters.length}</> },
  {
    caption: 'Priority',
    renderer: ({ value }) => <>{priorityLabel(value.priority)}</>
  }
];

const ruleProperties = (
  plugins: Plugin[],
  plugin: Plugin | undefined,
  domains: string[]
): PropertyEditorProperties<AutoRuleCreate> => [
  {
    key: 'name',
    caption: 'Rule Name',
    editor: et.text({ placeholder: 'Rule name', maxLength: 128 })
  },
  {
    key: 'enabled',
    caption: 'Status',
    editor: switchEditor({
      'aria-label': 'Rule status',
      offLabel: 'Disabled',
      onLabel: 'Enabled'
    })
  },
  {
    key: 'pluginId',
    caption: 'CAD',
    editor: selectEditor<string>(
      Object.fromEntries(
        plugins.map(plugin => [
          plugin.pluginId,
          { caption: plugin.pluginName, plugin }
        ])
      ),
      { renderer: CadName }
    )
  },
  {
    key: 'filters',
    caption: 'Target',
    editor: ({ value, onChange }) => (
      <TargetEditor
        filters={value}
        onChange={onChange}
        plugin={plugin}
        domains={domains}
      />
    )
  },
  {
    key: 'priority',
    caption: 'Priority',
    editor: ({ value, onChange }) => (
      <PriorityPicker
        value={value}
        onChange={priority => onChange(priority as AutoRule['priority'])}
      />
    )
  }
];

const advancedRuleProperties = (
  globalTimeEnabled: boolean
): PropertyEditorProperties<AutoRuleCreate> => [
  {
    key: 'maxRetries',
    caption: 'Max retries',
    editor: ({ value, onChange }) => (
      <NumberInput
        min={0}
        max={autoRunRetryLimit}
        step={1}
        value={value}
        onChange={n => onChange(n ?? NaN)}
      />
    )
  },
  {
    key: 'time',
    caption: 'Schedule',
    editor: ({ value, onChange }) => (
      <>
        <ExecutableTimeEditor value={value} onChange={onChange} />
        {value.enabled && globalTimeEnabled && (
          <small className={styles.scheduleHint}>
            Both schedules must allow registration.
          </small>
        )}
      </>
    )
  }
];

const RuleEditor = (props: {
  rule: AutoRuleCreate;
  complaints?: RuleComplaints;
  globalTimeEnabled: boolean;
  plugins: Plugin[];
  domains: string[];
  onChange: (value: AutoRuleCreate) => void;
}) => {
  const { rule, complaints, plugins, domains, onChange, globalTimeEnabled } =
    props;
  const plugin = plugins.find(p => p.pluginId === rule.pluginId);
  const properties = useMemo(
    () => ruleProperties(plugins, plugin, domains),
    [plugins, plugin, domains]
  );
  const advanced = useMemo(
    () => advancedRuleProperties(globalTimeEnabled),
    [globalTimeEnabled]
  );
  const [expanded, setExpanded] = useState(
    () => rule.maxRetries > 0 || rule.time.enabled
  );
  const editor = { value: rule, complaints, onChange };
  return (
    <>
      <PropertyEditor properties={properties} {...editor} />
      <details
        className={styles.advanced}
        open={expanded}
        onToggle={e => setExpanded(e.currentTarget.open)}
      >
        <summary>
          Advanced settings
          {!expanded && (complaints?.maxRetries || complaints?.time) && (
            <>
              {' '}
              <Badge variant="danger">Invalid</Badge>
            </>
          )}
        </summary>
        <PropertyEditor properties={advanced} {...editor} />
      </details>
    </>
  );
};

const TargetEditor = (props: {
  filters: string[];
  onChange: (filters: string[]) => void;
  plugin: Plugin | undefined;
  domains: string[];
}) => {
  const { filters, onChange, plugin, domains } = props;
  const fields = inputUiFields(domains);
  return (
    <div className={styles.editor}>
      {filters.map((text, i) => {
        const required = inputFilterAt(plugin?.inputs, i);
        return (
          <div className={styles.input} key={i}>
            {(filters.length > 1 || required) && (
              <div className={styles.row}>
                {filters.length > 1 && <strong>Series #{i}</strong>}
                {required && (
                  <small>
                    Required by CAD: <code>{required}</code>
                  </small>
                )}
                {i > 0 && (
                  <Button
                    size="small"
                    variant="link"
                    title="Remove series"
                    icon="material-close"
                    onClick={() => onChange(filters.filter((_, j) => i !== j))}
                  />
                )}
              </div>
            )}
            <SearchFrame>
              <SearchConditionBar
                fields={fields}
                schemaFields={inputFields}
                value={parseSearchQuery(text)}
                textPlaceholder="modality:MR seriesDescription:*T1*"
                onChange={node =>
                  onChange(
                    filters.map((f, j) =>
                      i === j ? printSearchQuery(node) : f
                    )
                  )
                }
              />
            </SearchFrame>
          </div>
        );
      })}
      <div className={styles.row}>
        <Button
          size="small"
          icon="material-add"
          disabled={filters.length >= (plugin?.inputs?.maxSeries ?? Infinity)}
          onClick={() => onChange([...filters, ''])}
        >
          Add series
        </Button>
        <small>
          {filters.length > 1
            ? 'Each additional filter must match exactly one other series in the same study and domain as Series #0.'
            : 'One job per matching target series.'}
        </small>
      </div>
      <small>
        Without a domain filter, the rule applies to all domains, including new
        ones.
      </small>
    </div>
  );
};

const makeGlobalProperties = (
  timeZone: string
): PropertyEditorProperties<AutoRunSettings> => [
  {
    key: 'enabled',
    caption: 'Automatic job registration',
    editor: switchEditor({
      'aria-label': 'Automatic job registration',
      offLabel: 'Disabled',
      onLabel: 'Enabled'
    })
  },
  {
    key: 'waitMinutes',
    caption: 'Transfer wait',
    editor: ({ value, onChange }) => (
      <div className={styles.duration}>
        <NumberInput
          aria-label="Transfer wait in minutes"
          min={0}
          value={value}
          onChange={n => onChange(n ?? NaN)}
        />
        min
        <small>
          Wait until no new images arrive for this long. For multiple series,
          check the whole study in the same domain.
        </small>
      </div>
    )
  },
  {
    key: 'maxAgeMinutes',
    caption: 'Registration deadline',
    editor: ({ value, onChange }) => (
      <div className={styles.duration}>
        <NumberInput
          aria-label="Registration deadline in minutes"
          min={1}
          value={value}
          onChange={n => onChange(n ?? NaN)}
        />
        min
        <small>
          Count from the last image received for the target series. This
          includes the transfer wait.
        </small>
      </div>
    )
  },
  {
    key: 'maxAcquisitionAgeHours',
    caption: 'Maximum scan age',
    editor: ({ value, onChange }) => (
      <div className={styles.duration}>
        <NumberInput
          aria-label="Maximum scan age in hours"
          min={1}
          placeholder="No limit"
          value={value ?? undefined}
          onChange={n => onChange(n ?? null)}
        />
        hr
        <small>
          Count from acquisition of the target series. Leave blank to allow
          older scans and unknown acquisition times.
        </small>
      </div>
    )
  },
  {
    key: 'time',
    caption: 'Global schedule',
    editor: ({ value, onChange }) => (
      <>
        <ExecutableTimeEditor value={value} onChange={onChange} />
        <small className={styles.scheduleHint}>
          Server time zone: {timeZone}
        </small>
      </>
    )
  }
];

type RuleComplaints = Partial<Record<keyof AutoRuleCreate, string>>;

const messages: Record<string, string> = {
  name: 'Enter a rule name.',
  start: 'Enter both times.',
  end: 'Enter both times.',
  waitMinutes: 'Enter a non-negative waiting period in whole minutes.',
  maxAgeMinutes: 'Enter a positive number of whole minutes.',
  maxAcquisitionAgeHours:
    'Enter a positive number of whole hours or leave the field empty.',
  maxRetries: 'Enter a whole number from 0 to ' + autoRunRetryLimit + '.'
};

const complaintsFor = (
  issues: readonly { path: PropertyKey[]; message: string; code: string }[] = []
) => {
  const complaints: Record<string, string> = {};
  for (const { path, message, code } of issues) {
    const key = String(path[0]);
    complaints[key] ??=
      code === 'custom' ? message : (messages[String(path.at(-1))] ?? message);
  }
  return complaints;
};

const validateRule = (rule: AutoRuleCreate, plugins: Plugin[]) => {
  const complaints = complaintsFor(
    autoRuleCreate.safeParse(rule).error?.issues
  );
  const plugin = plugins.find(p => p.pluginId === rule.pluginId);
  if (!plugin) complaints.pluginId = 'Unknown plug-in.';
  else {
    const error = seriesCountError(plugin.inputs, rule.filters.length);
    if (error) complaints.filters = error;
  }
  return complaints;
};

const newRule = (plugin: Plugin): AutoRuleCreate => ({
  name: '',
  enabled: false,
  pluginId: plugin.pluginId,
  priority: 0,
  maxRetries: 0,
  time: unrestrictedTime(),
  filters: ['']
});

const ruleValues = (rule: AutoRule): AutoRuleCreate => {
  const { name, enabled, pluginId, priority, maxRetries, time, filters } = rule;
  return { name, enabled, pluginId, priority, maxRetries, time, filters };
};

type Editing = { original?: AutoRule; value: AutoRuleCreate };

const AutoRunAdmin = () => {
  const { data: stored } = useSuspenseQuery(autoRunQuery());
  const { data: rules } = useSuspenseQuery(autoRunRulesQuery());
  const { data: plugins } = useSuspenseQuery(allPluginsQuery());
  const { data: domains } = useSuspenseQuery(domainsQuery());
  const client = useQueryClient();
  const showMessage = useShowMessage();
  const notify = (text: string) =>
    showMessage(text, 'success', { short: true, tag: 'auto-run' });

  const [draft, setDraft] = useState<AutoRunView>();
  const { settings, updatedAt, timeZone } = draft ?? stored;
  const globalProperties = useMemo(
    () => makeGlobalProperties(timeZone),
    [timeZone]
  );
  const globalComplaints = complaintsFor(
    autoRunSettings.safeParse(settings).error?.issues
  );
  const invalidGlobal = Object.keys(globalComplaints).length > 0;
  const [editing, setEditing] = useState<Editing>();
  const original = editing?.original;
  const rule = editing?.value;
  const complaints = rule ? validateRule(rule, plugins) : {};
  const invalidRule = Object.keys(complaints).length > 0;
  const ruleDirty =
    !!rule &&
    (!original ||
      JSON.stringify(rule) !== JSON.stringify(ruleValues(original)));
  const columns = useMemo(() => ruleColumns(plugins), [plugins]);

  const preview = useMutation({
    mutationFn: (value: AutoRuleCreate) =>
      api<AutoRunPreview>(endpoint + '/preview', {
        method: 'POST',
        data: { settings, rule: value, ruleId: original?.ruleId },
        handleErrors: true
      })
  });
  const save = useMutation({
    mutationFn: () =>
      api<AutoRunView>(endpoint, {
        method: 'PUT',
        data: { settings, updatedAt },
        handleErrors: true
      }),
    onSuccess: data => {
      client.setQueryData(autoRunQuery().queryKey, data);
      setDraft(undefined);
      notify('Auto Run settings saved.');
    }
  });
  const saveRule = useMutation({
    mutationFn: async (action: 'save' | 'delete') => {
      const path = 'admin/auto-run-rules';
      if (action === 'delete' && original)
        return api(path + '/' + original.ruleId, {
          method: 'DELETE',
          data: { updatedAt: original.updatedAt },
          handleErrors: true
        });
      if (original)
        return api(path + '/' + original.ruleId, {
          method: 'PATCH',
          data: { ...rule, updatedAt: original.updatedAt },
          handleErrors: true
        });
      return api(path, { method: 'POST', data: rule, handleErrors: true });
    },
    onSuccess: async (_, action) => {
      await client.invalidateQueries({
        queryKey: autoRunRulesQuery().queryKey
      });
      setEditing(undefined);
      preview.reset();
      notify(action === 'delete' ? 'Rule deleted.' : 'Rule saved.');
    }
  });
  const busy = save.isPending || saveRule.isPending;
  useBlocker({
    disabled: !draft && !ruleDirty && !busy,
    enableBeforeUnload: () => !!draft || ruleDirty,
    shouldBlockFn: () =>
      busy || !window.confirm('Discard unsaved Auto Run changes?')
  });
  const update = (next: AutoRunSettings) => {
    preview.reset();
    save.reset();
    setDraft(
      JSON.stringify(next) === JSON.stringify(stored.settings)
        ? undefined
        : { settings: next, updatedAt, timeZone }
    );
  };
  const edit = async (item?: AutoRule) => {
    if (item && item.ruleId === original?.ruleId) return;
    if (ruleDirty && !(await confirm('Discard unsaved changes to this rule?')))
      return;
    saveRule.reset();
    preview.reset();
    setEditing(
      item
        ? { original: item, value: ruleValues(item) }
        : { value: newRule(plugins[0]) }
    );
  };
  const warning = (
    <Alert variant="info">
      The next scan includes existing series within the time limits, even if a
      manual job or another rule has already used them.
    </Alert>
  );
  return (
    <AdminContainer
      title={
        <>
          Auto Run
          {!stored.settings.enabled && (
            <Badge className={styles.disabledBadge}>Disabled</Badge>
          )}
        </>
      }
      icon="material-autorenew"
      className={styles.page}
    >
      {/* A fieldset can collapse the grid's query container in Chromium. */}
      <div {...(busy ? { inert: '' } : {})}>
        <Panel>
          <PanelHeader>Settings</PanelHeader>
          <PanelBody>
            {draft &&
              settings.enabled &&
              !stored.settings.enabled &&
              rules.some(r => r.enabled) &&
              warning}
            {save.error && (
              <Alert variant="danger">{message(save.error)}</Alert>
            )}
            <PropertyEditor
              properties={globalProperties}
              value={settings}
              complaints={globalComplaints}
              onChange={update}
            />
          </PanelBody>
          <PanelFooter className={u.textCenter}>
            <Button
              variant="link"
              disabled={!draft}
              onClick={() => {
                setDraft(undefined);
                preview.reset();
                save.reset();
              }}
            >
              Reset
            </Button>
            <Button
              variant="primary"
              disabled={!draft || invalidGlobal}
              onClick={() => save.mutate()}
            >
              Save
            </Button>
          </PanelFooter>
        </Panel>
        <section>
          <h2>
            <Icon icon="material-checklist" /> Rules
          </h2>
          <EditorList
            title="Rules"
            items={rules}
            primaryKey="ruleId"
            listColumns={columns}
            isRowMuted={isDisabled}
            active={rules.find(r => r.ruleId === original?.ruleId)}
            onCreate={plugins.length ? () => edit() : undefined}
            onEdit={(_, item) => edit(item)}
          />
          {!plugins.length && (
            <p>Register a CAD plug-in before creating rules.</p>
          )}
        </section>
        {rule && (
          <EditorPanel
            key={original?.ruleId ?? 'new'}
            target={original?.name ?? null}
            headerAction={
              original && (
                <ActionPopover
                  className={styles.deleteRule}
                  variant="link"
                  size="small"
                  align="end"
                  popupLabel="Delete rule"
                  title={
                    <>
                      <Icon icon="material-delete" /> Delete rule
                    </>
                  }
                >
                  <ConfirmPanel
                    heading="Delete rule?"
                    submitLabel="Delete"
                    onSubmit={() => saveRule.mutate('delete')}
                  >
                    Delete <strong>{original.name}</strong>? Existing jobs will
                    be kept.
                  </ConfirmPanel>
                </ActionPopover>
              )
            }
            invalid={!ruleDirty || invalidRule}
            onSaveClick={() => saveRule.mutate('save')}
            onCancelClick={() => {
              setEditing(undefined);
              preview.reset();
              saveRule.reset();
            }}
          >
            <section className={styles.editor}>
              {stored.settings.enabled &&
                rule.enabled &&
                !original?.enabled &&
                warning}
              {saveRule.error && (
                <Alert variant="danger">{message(saveRule.error)}</Alert>
              )}
              <RuleEditor
                rule={rule}
                globalTimeEnabled={settings.time.enabled}
                complaints={complaints}
                plugins={plugins}
                domains={domains}
                onChange={value => {
                  preview.reset();
                  saveRule.reset();
                  setEditing({ original, value });
                }}
              />
              <div className={styles.row}>
                <Button
                  icon="material-visibility"
                  disabled={preview.isPending || invalidGlobal || invalidRule}
                  onClick={() => preview.mutate(rule)}
                >
                  {preview.isPending ? 'Checking…' : 'Preview'}
                </Button>
                <small>
                  Checks the current settings as if enabled. No jobs are
                  registered.
                </small>
              </div>
              {preview.error && (
                <Alert variant="danger">{message(preview.error)}</Alert>
              )}
              {preview.data && <Preview result={preview.data} />}
            </section>
          </EditorPanel>
        )}
      </div>
    </AdminContainer>
  );
};
export default AutoRunAdmin;
