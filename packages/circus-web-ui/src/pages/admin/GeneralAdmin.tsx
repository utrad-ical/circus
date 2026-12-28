import u from '#components/utilities.module.css';
import Button from '#components/Button.tsx';
import React, { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '#utils/api.ts';
import useShowMessage from '#utils/useShowMessage.ts';
import styles from './GeneralAdmin.module.css';
import AdminContainer from './AdminContainer.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import PropertyEditor from '#components/PropertyEditor.tsx';
import * as et from '#components/editorTypes.tsx';
import Select from '#components/Select.tsx';
import { complaintsFromIssues } from './EditorPage.tsx';
import {
  type ServerParams,
  serverParamsQuery,
  domainsQuery
} from '../../queries.ts';

type Settings = ServerParams;

const NameInput = et.text();
const makeDomainsEditor = (savedDomains: string[]) => {
  const DomainEditor: et.Editor<string> = props => {
    const { value } = props;
    return (
      <div className={styles.domain}>
        <NameInput {...props} />
        {savedDomains.includes(value) && (
          <Link to="/admin/permissions" search={{ by: 'domain', id: value }}>
            Permissions
          </Link>
        )}
      </div>
    );
  };
  return et.arrayOf(DomainEditor, '');
};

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
      await queryClient.invalidateQueries({
        queryKey: domainsQuery().queryKey
      });
      await loadSettings();
    } catch (err: any) {
      setComplaints(complaintsFromIssues(err.response?.data?.issues));
    }
  };

  const domainsEditor = useMemo(
    () => makeDomainsEditor(savedSettings.domains),
    [savedSettings.domains]
  );
  const properties = useMemo(
    () =>
      [
        {
          caption: 'Domains',
          key: 'domains',
          editor: domainsEditor
        },
        {
          caption: 'Default Domain',
          key: 'defaultDomain',
          editor: (props: any) => (
            <Select options={settings.domains} {...props} />
          )
        }
      ] as PropertyEditorProperties<Settings>,
    [settings.domains, domainsEditor]
  );

  return (
    <AdminContainer
      className={styles.settings}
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
