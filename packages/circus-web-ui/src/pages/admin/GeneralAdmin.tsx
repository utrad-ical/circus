import u from '#components/utilities.module.css';
import Button from '#components/Button.tsx';
import React, { useState, useMemo } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '#utils/api.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import AdminContainer from './AdminContainer.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import PropertyEditor from '#components/PropertyEditor.tsx';
import * as et from '#components/editorTypes.tsx';
import Select from '#components/Select.tsx';
import { complaintsFromIssues } from './EditorPage.tsx';
import { type ServerParams, serverParamsQuery } from '../../queries.ts';

type Settings = ServerParams;

const arrayOfStringsEditor = et.arrayOf(et.text(), '');

const GeneralAdmin: React.FC<{}> = props => {
  const queryClient = useQueryClient();
  const { data: savedSettings } = useSuspenseQuery(serverParamsQuery());
  const [settings, setSettings] = useState<Settings>(savedSettings);
  const [complaints, setComplaints] = useState({});
  const showMessage = useShowMessage();

  const loadSettings = async () => {
    setSettings(await queryClient.fetchQuery(serverParamsQuery()));
    setComplaints({});
  };

  const handlePropertyChange = (value: Settings) => {
    if (value.domains.indexOf(value.defaultDomain) === -1) {
      value.defaultDomain = '';
    }
    if (value.defaultDomain === '' && value.domains.length > 0) {
      value.defaultDomain = value.domains[0];
    }
    setSettings(value);
  };

  const handleSaveClick = async () => {
    const newSettings: Settings = {
      ...settings,
      domains: settings.domains
        .map(d => (typeof d === 'string' ? d.trim() : ''))
        .filter(d => typeof d === 'string' && d.length > 0)
    };
    setSettings(newSettings);
    try {
      await api('admin/server-params', {
        method: 'put',
        data: newSettings,
        handleErrors: [400]
      });
      showMessage('Settings saved.', 'success', {
        tag: 'general-admin',
        short: true
      });
      await loadSettings();
    } catch (err: any) {
      setComplaints(complaintsFromIssues(err.response?.data?.issues));
    }
  };

  const properties = useMemo(
    () =>
      [
        {
          caption: 'Domains',
          key: 'domains',
          editor: arrayOfStringsEditor
        },
        {
          caption: 'Default Domain',
          key: 'defaultDomain',
          editor: (props: any) => (
            <Select options={settings.domains} {...props} />
          )
        }
      ] as PropertyEditorProperties<Settings>,
    [settings.domains]
  );

  return (
    <AdminContainer
      title="General Server Configuration"
      icon="material-grid_view"
    >
      <PropertyEditor
        value={settings}
        complaints={complaints}
        properties={properties}
        onChange={handlePropertyChange}
      />
      <p className={u.textCenter}>
        <Button variant="primary" onClick={handleSaveClick}>
          Save
        </Button>
        <Button variant="link" onClick={loadSettings}>
          Cancel
        </Button>
      </p>
    </AdminContainer>
  );
};

export default GeneralAdmin;
