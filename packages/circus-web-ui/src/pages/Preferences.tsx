import u from '#components/utilities.module.css';
import Input from '#components/Input.tsx';
import Panel, { PanelHeader, PanelBody } from '#components/Panel.tsx';
import { selectEditor } from '#components/Select.tsx';
import Button from '#components/Button.tsx';
import * as et from '#components/editorTypes.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import PropertyEditor from '#components/PropertyEditor.tsx';
import Icon from '#components/Icon.tsx';
import LabelColorsEditor from '#components/LabelColorsEditor.tsx';
import { labeledSlider } from '#components/LabeledSlider.tsx';
import React, { useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { discardPatientInfo } from '#utils/patientInfoCache.ts';
import { useUserPreferences } from '#utils/useLoginUser.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import type { UserPreferences } from '@utrad-ical/circus-api-schema';
import ScrollbarEditor from './ScrollBarsEditor.tsx';
import SearchPresetsEditor from './SearchPresetsEditor.tsx';
import { preferencesQuery } from '../queries.ts';

const TemplateEditor: et.Editor<string[] | undefined> = props => {
  const { value = [], onChange } = props;
  const [newTemplate, setNewTemplate] = useState<string>('');
  const handleDeleteClick = (deleteMessage: string) => {
    const newValue = value.filter(message => message !== deleteMessage);
    onChange(newValue);
  };

  const handleAddClick = (addMessage: string) => {
    setNewTemplate('');
    if (
      value.some(message => {
        message === addMessage;
      })
    ) {
      return;
    }
    const newValue = value.concat(addMessage).sort();
    onChange(newValue);
  };

  const canNotAdd = () => {
    return (
      newTemplate.length < 1 || value.some(message => message === newTemplate)
    );
  };

  return (
    <>
      <span
        className="revision-message-template"
        style={{ display: 'flex', alignItems: 'center', gap: '0.5em' }}
      >
        <label style={{ whiteSpace: 'nowrap' }}>New Template</label>
        <Input
          type="text"
          autoFocus
          value={newTemplate}
          onChange={(ev: any) => setNewTemplate(ev.target.value)}
        />
        <Button
          variant="primary"
          disabled={canNotAdd()}
          onClick={() => handleAddClick(newTemplate)}
        >
          Add
        </Button>
      </span>
      {!Array.isArray(value) || !value.length ? (
        <div className={u.muted}>(no templates)</div>
      ) : (
        <ul className={u.plainList}>
          {value.map(message => {
            return (
              <li key={message}>
                {message}{' '}
                <Button
                  size="xsmall"
                  variant="primary"
                  icon="material-close"
                  onClick={() => handleDeleteClick(message)}
                >
                  Delete
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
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
    editor: et.checkbox({ label: 'show' }) as et.Editor<boolean | undefined>
  }
];

const circusDBProperties: PropertyEditorProperties<UserPreferences> = [
  {
    key: 'referenceLine',
    caption: 'Reference lines',
    editor: et.checkbox({ label: 'show' }) as et.Editor<boolean | undefined>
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
    editor: et.checkbox({
      label: 'Always maintain aspect ratio (Shift + Drag to invert)'
    }) as et.Editor<boolean | undefined>
  },
  {
    key: 'fixCenterOfGravity',
    caption: 'Lock center of gravity',
    editor: et.checkbox({
      label: 'Always Lock center of gravity (Ctrl + Drag to invert)'
    }) as et.Editor<boolean | undefined>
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

const Preferences: React.FC<{}> = props => {
  const showMessage = useShowMessage();
  const [, updatePreferences] = useUserPreferences();
  const queryClient = useQueryClient();
  const { data: savedSettings } = useSuspenseQuery(preferencesQuery());
  const [settings, setSettings] = useState<UserPreferences>(savedSettings);
  const [changingVisibility, setChangingVisibility] = useState<Promise<void>>();

  // Let the next page load only after clearing the previous view's data.
  useBlocker({
    disabled: !changingVisibility,
    enableBeforeUnload: false,
    shouldBlockFn: () =>
      changingVisibility?.then(
        () => false,
        () => true
      ) ?? false
  });

  const loadSettings = async () =>
    setSettings(await queryClient.fetchQuery(preferencesQuery()));

  const saveClick = async () => {
    let save = updatePreferences(settings);
    if (settings.personalInfoView !== savedSettings.personalInfoView) {
      save = save.then(() => discardPatientInfo(queryClient));
      setChangingVisibility(save);
    }
    try {
      await save;
    } catch {
      // The API has shown the error.
      return;
    } finally {
      setChangingVisibility(undefined);
    }
    showMessage('Your preference was saved.', 'success', { short: true });
    await loadSettings();
  };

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
            value={settings}
            properties={appearanceProperties}
            onChange={setSettings}
          />
        </PanelBody>
      </Panel>
      <Panel>
        <PanelHeader>
          <Icon icon="material-bookmarks" /> Search Presets
        </PanelHeader>
        <PanelBody>
          <SearchPresetsEditor value={settings} onChange={setSettings} />
        </PanelBody>
      </Panel>
      <Panel>
        <PanelHeader>
          <Icon icon="circus-case" /> CIRCUS DB
        </PanelHeader>
        <PanelBody>
          <PropertyEditor
            value={settings}
            properties={circusDBProperties}
            onChange={setSettings}
          />
        </PanelBody>
      </Panel>
      <p className={u.textCenter}>
        <Button
          variant="primary"
          onClick={saveClick}
          disabled={!!changingVisibility}
        >
          Save
        </Button>
        <Button variant="link" onClick={loadSettings}>
          Reset
        </Button>
      </p>
    </div>
  );
};

export default Preferences;
