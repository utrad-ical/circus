import React, { useState } from 'react';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery
} from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { ulid } from 'ulid';
import {
  autoRunnerSettings,
  unrestrictedTime,
  inputFields,
  inputFilterAt,
  seriesCountError,
  type AutoRule,
  type AutoRunnerSettings,
  type AutoRunnerPreview,
  type AutoRunnerView,
  type Plugin
} from '@utrad-ical/circus-api-schema';
import {
  parseSearchQuery,
  printSearchQuery
} from '@utrad-ical/circus-api-schema/searchQuery';
import classnames from 'classnames';
import table from '#components/table.module.css';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import Input from '#components/Input.tsx';
import NumberInput from '#components/NumberInput.tsx';
import Select from '#components/Select.tsx';
import SearchConditionBar from '#components/searchCondition/SearchConditionBar.tsx';
import { api } from '#utils/api.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { ApiHttpError } from '#utils/apiHttpError.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import {
  allPluginsQuery,
  autoRunnerQuery,
  domainsQuery
} from '../../queries.ts';
import { PriorityPicker } from '../JobControls.tsx';
import AdminContainer from './AdminContainer.tsx';
import ExecutableTimeEditor from './ExecutableTimeEditor.tsx';
import { inputUiFields } from './PluginInputsEditor.tsx';
import styles from './AutoRunnerAdmin.module.css';

const endpoint = 'admin/auto-runner';
const message = (error: Error) =>
  (error instanceof ApiHttpError &&
    (error.response.data as { error?: string })?.error) ||
  apiErrorMessage(error);

const Preview = (props: { result: AutoRunnerPreview }) => {
  const {
    result: { matched, eligible, reasons, samples }
  } = props;
  return (
    <section className={styles.preview}>
      <strong>
        {eligible} eligible / {matched} matching primary series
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

const RuleEditor = (props: {
  rule: AutoRule;
  plugins: Plugin[];
  domains: string[];
  onChange: (changes: Partial<AutoRule>) => void;
  onRemove: () => void;
}) => {
  const { rule, plugins, domains, onChange, onRemove } = props;
  const { filters, pluginId } = rule;
  const plugin = plugins.find(p => p.pluginId === pluginId);
  const fields = inputUiFields(domains);
  const options = Object.fromEntries(
    plugins.map(p => [p.pluginId, p.pluginName + ' ' + p.version])
  );
  return (
    <>
      <div className={styles.row}>
        <label className={styles.name}>
          Name
          <Input
            value={rule.name}
            placeholder="Rule name"
            maxLength={128}
            onChange={e => onChange({ name: e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={e => onChange({ enabled: e.target.checked })}
          />
          Enabled
        </label>
        <Button
          variant="link"
          size="small"
          icon="material-delete"
          onClick={onRemove}
        >
          Remove rule
        </Button>
      </div>
      <div className={styles.row}>
        CAD{' '}
        <Select
          options={options}
          value={pluginId}
          onChange={pluginId => onChange({ pluginId })}
        />
        Priority{' '}
        <PriorityPicker
          value={rule.priority}
          onChange={priority =>
            onChange({ priority: priority as AutoRule['priority'] })
          }
        />
        <label>
          Max retries
          <NumberInput
            min={0}
            step={1}
            value={rule.maxRetries}
            onChange={n => onChange({ maxRetries: n ?? NaN })}
          />
        </label>
      </div>
      <ExecutableTimeEditor
        value={rule.time}
        onChange={time => onChange({ time })}
      />
      {filters.map((text, i) => {
        const required = inputFilterAt(plugin?.inputs, i);
        return (
          <div className={styles.input} key={i}>
            <div className={styles.row}>
              <strong>{i === 0 ? 'Primary' : 'Input ' + (i + 1)}</strong>
              {required && (
                <small>
                  Required by CAD: <code>{required}</code>
                </small>
              )}
              {i > 0 && (
                <Button
                  size="small"
                  variant="link"
                  title="Remove input"
                  icon="material-close"
                  onClick={() =>
                    onChange({ filters: filters.filter((_, j) => i !== j) })
                  }
                />
              )}
            </div>
            <SearchConditionBar
              fields={fields}
              schemaFields={inputFields}
              value={parseSearchQuery(text)}
              textPlaceholder="modality:MR seriesDescription:*T1*"
              onChange={node =>
                onChange({
                  filters: filters.map((f, j) =>
                    i === j ? printSearchQuery(node) : f
                  )
                })
              }
            />
          </div>
        );
      })}
      <div className={styles.row}>
        <Button
          size="small"
          icon="material-add"
          disabled={filters.length >= (plugin?.inputs?.maxSeries ?? Infinity)}
          onClick={() => onChange({ filters: [...filters, ''] })}
        >
          Add input
        </Button>
        <small>
          {filters.length > 1
            ? 'Each additional input must match exactly one other series in the same study and domain.'
            : 'One job per matching primary series.'}
        </small>
      </div>
      <small>
        Without a domain filter, the rule applies to all domains, including new
        ones.
      </small>
    </>
  );
};

const validate = (settings: AutoRunnerSettings, plugins: Plugin[]) => {
  const parsed = autoRunnerSettings.safeParse(settings);
  if (!parsed.success) {
    const { path, message } = parsed.error.issues[0];
    const index = path[1];
    const label =
      typeof index === 'number' ? 'Rule ' + (index + 1) + ' · ' : '';
    const field = path.at(-1);
    if (field === 'name') return label + 'Enter a rule name.';
    if (field === 'start' || field === 'end')
      return label + 'Enter both times.';
    if (field === 'intervalSeconds')
      return 'Check interval must be 1–86400 seconds.';
    if (field === 'waitMinutes')
      return 'Enter a non-negative waiting period in whole minutes.';
    if (field === 'maxAgeMinutes')
      return 'Enter a positive number of whole minutes for the last image.';
    if (field === 'maxAcquisitionAgeHours')
      return 'Enter a positive number of whole hours or leave the acquisition limit empty.';
    if (field === 'maxRetries')
      return label + 'Enter a non-negative whole number of retries.';
    return label + message;
  }
  for (const rule of settings.rules) {
    const plugin = plugins.find(p => p.pluginId === rule.pluginId);
    if (!plugin) return rule.name + ' · Unknown plug-in.';
    const error = seriesCountError(plugin.inputs, rule.filters.length);
    if (error) return rule.name + ' · ' + error;
  }
};

const AutoRunnerAdmin = () => {
  const { data: stored } = useSuspenseQuery(autoRunnerQuery());
  const { data: plugins } = useSuspenseQuery(allPluginsQuery());
  const { data: domains } = useSuspenseQuery(domainsQuery());
  const client = useQueryClient();
  const notify = useShowMessage();
  const [draft, setDraft] = useState<AutoRunnerView>();
  const { settings, version, timeZone } = draft ?? stored;
  const { rules } = settings;
  const [selected, setSelected] = useState<string>();
  const rule = rules.find(r => r.ruleId === selected) ?? rules[0];
  const preview = useMutation({
    mutationFn: (data: AutoRunnerSettings) =>
      api<AutoRunnerPreview>(endpoint + '/preview', {
        method: 'POST',
        data,
        handleErrors: true
      })
  });
  const save = useMutation({
    mutationFn: () =>
      api<AutoRunnerView>(endpoint, {
        method: 'PUT',
        data: { settings, version },
        handleErrors: true
      }),
    onSuccess: data => {
      client.setQueryData(autoRunnerQuery().queryKey, data);
      setDraft(undefined);
      notify('Auto Runner settings saved.');
    }
  });
  useBlocker({
    disabled: !draft,
    enableBeforeUnload: () => !!draft,
    shouldBlockFn: () =>
      save.isPending || !window.confirm('Discard unsaved Auto Runner changes?')
  });
  const update = (changes: Partial<AutoRunnerSettings>) => {
    preview.reset();
    save.reset();
    setDraft({ settings: { ...settings, ...changes }, version, timeZone });
  };
  const add = () => {
    const ruleId = ulid().toLowerCase();
    const plugin = plugins[0];
    const next: AutoRule = {
      ruleId,
      name: '',
      enabled: false,
      pluginId: plugin.pluginId,
      priority: 0,
      maxRetries: 0,
      time: unrestrictedTime(),
      filters: ['']
    };
    update({ rules: [...rules, next] });
    setSelected(ruleId);
  };
  const error = validate(settings, plugins);
  const sample = { ...settings, rules: [rule] };
  return (
    <AdminContainer
      title="Auto Runner"
      icon="material-autorenew"
      className={styles.page}
    >
      <fieldset disabled={save.isPending}>
        <div className={styles.toolbar}>
          <label>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={e => update({ enabled: e.target.checked })}
            />
            Enable automatic job registration
          </label>
          <small>Server time zone: {timeZone}</small>
          <div className={styles.spacer} />
          <Button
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
            disabled={!draft || !!error}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
        </div>
        {draft &&
          settings.enabled &&
          rules.some(
            r =>
              r.enabled &&
              (!stored.settings.enabled ||
                !stored.settings.rules.some(
                  saved => saved.ruleId === r.ruleId && saved.enabled
                ))
          ) && (
            <Alert variant="info">
              The next scan includes existing series within the time limits,
              even if a manual job or another rule has already used them.
            </Alert>
          )}
        {save.error && <Alert variant="danger">{message(save.error)}</Alert>}
        {error && <Alert variant="warning">{error}</Alert>}
        <section className={styles.global}>
          <div className={styles.row}>
            <label>
              Check every{' '}
              <NumberInput
                min={1}
                max={86400}
                value={settings.intervalSeconds}
                onChange={n => update({ intervalSeconds: n ?? NaN })}
              />{' '}
              sec
            </label>
            <label>
              Wait for{' '}
              <NumberInput
                min={0}
                value={settings.waitMinutes}
                onChange={n => update({ waitMinutes: n ?? NaN })}
              />{' '}
              min
            </label>
            <label>
              Last image within{' '}
              <NumberInput
                min={1}
                value={settings.maxAgeMinutes}
                onChange={n => update({ maxAgeMinutes: n ?? NaN })}
              />{' '}
              min
            </label>
            <label>
              Acquired within{' '}
              <NumberInput
                min={1}
                placeholder="Any"
                value={settings.maxAcquisitionAgeHours ?? undefined}
                onChange={n => update({ maxAcquisitionAgeHours: n ?? null })}
              />{' '}
              hr
            </label>
          </div>
          <small>
            Wait after the last image in the series, or in the whole study for
            multiple inputs. Age limits apply to the primary series.
          </small>
          <ExecutableTimeEditor
            value={settings.time}
            onChange={time => update({ time })}
          />
          {(settings.time.enabled || rule?.time.enabled) && (
            <small>
              Both schedules must allow registration. Queued jobs can start at
              any time.
            </small>
          )}
        </section>
        <div className={styles.layout}>
          <div className={styles.list}>
            <div className={styles.row}>
              <strong>Rules ({rules.length})</strong>
              <Button
                icon="material-add"
                size="small"
                onClick={add}
                disabled={!plugins.length}
              >
                New rule
              </Button>
            </div>
            {rules.map((r, i) => (
              <button
                type="button"
                key={r.ruleId}
                aria-pressed={rule === r}
                onClick={() => {
                  setSelected(r.ruleId);
                  preview.reset();
                }}
              >
                <span>{r.name || 'Rule ' + (i + 1)}</span>
                <small>{r.enabled ? 'On' : 'Off'}</small>
              </button>
            ))}
          </div>
          {rule ? (
            <section className={styles.editor}>
              <RuleEditor
                key={rule.ruleId}
                rule={rule}
                plugins={plugins}
                domains={domains}
                onChange={changes =>
                  update({
                    rules: rules.map(r =>
                      r === rule ? { ...rule, ...changes } : r
                    )
                  })
                }
                onRemove={() =>
                  update({ rules: rules.filter(r => r !== rule) })
                }
              />
              <div className={styles.row}>
                <Button
                  icon="material-visibility"
                  disabled={preview.isPending || !!validate(sample, plugins)}
                  onClick={() => preview.mutate(sample)}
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
          ) : (
            <p>
              {plugins.length
                ? 'Create a rule to select a CAD plug-in and its input series.'
                : 'Register a CAD plug-in before creating rules.'}
            </p>
          )}
        </div>
      </fieldset>
    </AdminContainer>
  );
};
export default AutoRunnerAdmin;
