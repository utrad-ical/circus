import Badge from '#components/Badge.tsx';
import React, { useMemo, type FC } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import EditorPage from './EditorPage.tsx';
import { assignableGroupsQuery } from '../../queries.ts';
import MultiSelect from '#components/MultiSelect.tsx';
import Switch, { switchEditor } from '#components/Switch.tsx';
import Select from '#components/Select.tsx';
import * as et from '#components/editorTypes.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import type {
  UserCreate,
  UserForAdmin,
  UserPreferences
} from '@utrad-ical/circus-api-schema';

const makeEmptyItem = (): UserCreate => {
  return {
    userEmail: '',
    loginId: '',
    description: '',
    password: '',
    groups: [],
    preferences: { theme: 'mode_white', personalInfoView: false },
    loginEnabled: true
  };
};

type Preferences = Required<
  Pick<UserPreferences, 'theme' | 'personalInfoView'>
>;

const PreferenceEditor: FC<{
  value: Preferences;
  onChange: (newValue: Preferences) => void;
}> = props => {
  return (
    <div>
      <label>
        <span>Theme:</span>
        <Select
          options={{ mode_white: 'White', mode_black: 'Black' }}
          value={props.value.theme}
          onChange={(v: string | number) =>
            props.onChange({ ...props.value, theme: v as Preferences['theme'] })
          }
        />
      </label>
      <br />
      <label>
        <span>Show Personal Info:</span>&ensp;
        <Switch
          value={props.value.personalInfoView}
          onChange={personalInfoView =>
            props.onChange({ ...props.value, personalInfoView })
          }
        />
      </label>
    </div>
  );
};

const isDisabled = (user: UserForAdmin) => !user.loginEnabled;

const UserAdmin = () => {
  const { data: groups } = useSuspenseQuery(assignableGroupsQuery());

  const editorProperties = useMemo<any>(() => {
    const groupIdMap: Record<number, string> = {};
    groups.forEach(g => (groupIdMap[g.groupId] = g.groupName));
    return [
      { caption: 'User Email', key: 'userEmail', editor: et.text() },
      { caption: 'Login Name', key: 'loginId', editor: et.text() },
      { caption: 'Description', key: 'description', editor: et.text() },
      { caption: 'Password', key: 'password', editor: et.password() },
      {
        caption: 'Groups',
        key: 'groups',
        editor: (props: any) => (
          <MultiSelect options={groupIdMap} numericalValue {...props} />
        )
      },
      {
        caption: 'Preferences',
        key: 'preferences',
        editor: PreferenceEditor
      },
      {
        caption: 'Login Enabled',
        key: 'loginEnabled',
        editor: switchEditor({
          'aria-label': 'Login Enabled',
          offLabel: 'Disabled',
          onLabel: 'Enabled',
          offMessage: 'Existing sessions and API tokens are also suspended.'
        })
      }
    ];
  }, [groups]);

  const listColumns = useMemo<DataGridColumnDefinition<UserForAdmin>[]>(
    () => [
      { key: 'userEmail', caption: 'User ID (E-mail)' },
      {
        caption: 'Login Name',
        renderer: ({ value }) => (
          <>
            {value.loginId} {isDisabled(value) && <Badge>Disabled</Badge>}
          </>
        )
      },
      { key: 'description', caption: 'Description' },
      {
        key: 'groups',
        renderer: ({ value: item }) => {
          return (
            <>
              {item.groups.map(groupId => {
                const group = groups.find(g => g.groupId === groupId);
                if (!group) return null;
                const style = group.privileged ? 'danger' : 'default';
                return (
                  <Badge variant={style} key={groupId}>
                    {group.groupName}
                  </Badge>
                );
              })}
            </>
          );
        },
        caption: 'Groups'
      }
    ],
    [groups]
  );

  return (
    <EditorPage
      title="Users"
      requiredPrivilege="manageUsers"
      icon="material-person"
      resource={{ endPoint: 'admin/users', primaryKey: 'userEmail' }}
      editorProperties={editorProperties}
      listColumns={listColumns}
      isRowMuted={isDisabled}
      makeEmptyItem={makeEmptyItem}
    />
  );
};

export default UserAdmin;
