import u from '#components/utilities.module.css';
import Input from '#components/Input.tsx';
import Panel, { PanelHeader, PanelBody } from '#components/Panel.tsx';
import { switchEditor } from '#components/Switch.tsx';
import { selectEditor } from '#components/Select.tsx';
import Button from '#components/Button.tsx';
import { AddItemButton } from '#components/ArrayEditor.tsx';
import * as et from '#components/editorTypes.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import PropertyEditor from '#components/PropertyEditor.tsx';
import Icon from '#components/Icon.tsx';
import LabelColorsEditor from '#components/LabelColorsEditor.tsx';
import { labeledSlider } from '#components/LabeledSlider.tsx';
import React, { useEffect, useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { usePreferenceEditor } from '#utils/usePreferenceEditor.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import ScrollbarEditor from './ScrollBarsEditor.tsx';
import SearchPresetsEditor from './SearchPresetsEditor.tsx';
import { preferencesQuery } from '../queries.ts';
import styles from './Preferences.module.css';

const TemplateEditor: et.Editor<string[] | undefined> = props => {
  const { value = [], onChange, disabled } = props;
  const [draft, setDraft] = useState('');
  const canAdd = !disabled && draft.trim() !== '' && !value.includes(draft);

  const add = () => {
    if (!canAdd) return;
    onChange([...value, draft].sort());
    setDraft('');
  };

  return (
    <ul className={styles.templates}>
      {value.map(message => (
        <li key={message}>
          <span>{message}</span>
          <Button
            variant="link"
            size="xsmall"
            icon="material-close"
            title="Remove"
            aria-label={`Remove ${message}`}
            disabled={disabled}
            onClick={() => onChange(value.filter(item => item !== message))}
          />
        </li>
      ))}
      <li>
        <Input
          aria-label="New template"
          placeholder="New template"
          value={draft}
          disabled={disabled}
          onChange={ev => setDraft(ev.target.value)}
          onKeyDown={ev => {
            if (
              ev.key === 'Enter' &&
              !ev.nativeEvent.isComposing &&
              ev.keyCode !== 229
            )
              add();
          }}
        />
        <AddItemButton disabled={!canAdd} onClick={add}>
          Add
        </AddItemButton>
      </li>
    </ul>
  );
};

const appearanceProperties: PropertyEditorProperties<UserPreferences> = [
  {
    key: 'theme',
    caption: 'Color theme',
    editor: selectEditor({
      mode_white: 'White',
      mode_black: 'Black'
    }) as et.Editor<UserPreferences['theme']>
  },
  {
    key: 'personalInfoView',
    caption: 'Show personal info',
    editor: switchEditor({ 'aria-label': 'Show personal info' })
  }
];

const circusDBProperties: PropertyEditorProperties<UserPreferences> = [
  {
    key: 'referenceLine',
    caption: 'Reference lines',
    editor: switchEditor({ 'aria-label': 'Reference lines' })
  },
  {
    key: 'initailAlphaForNewLabels',
    caption: 'Initial alpha for new labels',
    editor: labeledSlider({
      min: 0,
      max: 1,
      step: 0.1,
      defaultValue: 1,
      label: value => `${Math.round(value * 100)}%`
    })
  },
  {
    key: 'labelColors',
    caption: 'Label colors',
    editor: LabelColorsEditor
  },
  {
    key: 'interpolationMode',
    caption: 'Interpolation mode',
    editor: selectEditor({
      nearestNeighbor: 'Nearest neighbor',
      trilinear: 'Trilinear filtering'
    }) as et.Editor<UserPreferences['interpolationMode']>
  },
  {
    key: 'windowPropagationScope',
    caption: 'Window propagation scope',
    editor: selectEditor({
      all: 'All',
      series: 'Per series',
      viewer: 'Per viewer'
    }) as et.Editor<
      NonNullable<UserPreferences['windowPropagationScope']> | undefined
    >
  },
  {
    key: 'scrollBarsInfo',
    caption: 'Scroll bars',
    editor: ScrollbarEditor
  },
  {
    key: 'maintainAspectRatio',
    caption: 'Maintain aspect ratio',
    editor: switchEditor({
      'aria-label': 'Maintain aspect ratio',
      offMessage: 'Shift + Drag to maintain aspect ratio.',
      onMessage: 'Shift + Drag to resize freely.'
    })
  },
  {
    key: 'fixCenterOfGravity',
    caption: 'Lock center of gravity',
    editor: switchEditor({
      'aria-label': 'Lock center of gravity',
      offMessage: 'Ctrl + Drag to lock the center of gravity.',
      onMessage: 'Ctrl + Drag to unlock the center of gravity.'
    })
  },
  {
    key: 'dimmedOutlineFor2DLabels',
    caption: '2D shapes visibility',
    editor: selectEditor({
      hide: 'No dimmed outline',
      show: '±2 slices',
      infinity: '±∞ slices'
    }) as et.Editor<UserPreferences['dimmedOutlineFor2DLabels']>
  },
  {
    key: 'revisionMessageTemplates',
    caption: 'Revision message templates',
    editor: TemplateEditor
  }
];

const Saved = () => {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 1800);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? (
    <span className={u.success} role="status" title="Saved">
      <Icon icon="material-check" />
      <span className={u.visuallyHidden}>Saved</span>
    </span>
  ) : null;
};

const Preferences = () => {
  const { data } = useSuspenseQuery(preferencesQuery());
  const { value, change, saved } = usePreferenceEditor(data);
  const onChange = (settings: UserPreferences, key: keyof UserPreferences) =>
    change(key, settings[key]);
  const renderStatus = (key: keyof UserPreferences) =>
    saved[key] ? <Saved key={saved[key]} /> : null;

  return (
    <div>
      <h1>
        <Icon icon="circus-preference" /> Preferences
      </h1>
      <Panel>
        <PanelHeader>
          <Icon icon="material-contrast" /> Appearance
        </PanelHeader>
        <PanelBody>
          <PropertyEditor
            value={value}
            properties={appearanceProperties}
            onChange={onChange}
            renderStatus={renderStatus}
          />
        </PanelBody>
      </Panel>
      <Panel>
        <PanelHeader>
          <Icon icon="material-bookmarks" /> Search Presets
        </PanelHeader>
        <PanelBody>
          <SearchPresetsEditor
            value={value}
            onChange={change}
            renderStatus={renderStatus}
          />
        </PanelBody>
      </Panel>
      <Panel>
        <PanelHeader>
          <Icon icon="circus-case" /> CIRCUS DB
        </PanelHeader>
        <PanelBody>
          <PropertyEditor
            value={value}
            properties={circusDBProperties}
            onChange={onChange}
            renderStatus={renderStatus}
          />
        </PanelBody>
      </Panel>
    </div>
  );
};

export default Preferences;
