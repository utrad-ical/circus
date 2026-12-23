import u from '#components/utilities.module.css';
import Alert from '#components/Alert.tsx';
import Panel, {
  PanelHeader,
  PanelBody,
  PanelFooter
} from '#components/Panel.tsx';
import Button from '#components/Button.tsx';
import type { PropertyEditorProperties } from '#components/PropertyEditor.tsx';
import PropertyEditor from '#components/PropertyEditor.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer
} from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import ResultsView from '#components/ResultsView.tsx';
import React, {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState
} from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { adminPageQuery } from '../../queries.ts';
import { defaultLimit, type PageSearch } from '#utils/listView.ts';
import styles from './EditorPage.module.css';
import { api } from '#utils/api.ts';
import { useLoginManager } from '#utils/loginManager.ts';
import AdminContainer from './AdminContainer.tsx';

const EditorPage = <Item extends object>(props: {
  listColumns: DataGridColumnDefinition<Item>[];
  listActions?: DataGridRenderer<Item>;
  resource: { endPoint: string; primaryKey: keyof Item & string };
  title: string;
  targetName?: (item: Item) => string;
  icon: string;
  makeEmptyItem: () => object;
  editorProperties: PropertyEditorProperties<any>;
  enableNewItem?: boolean;
  children?: ReactNode;
}) => {
  const [editing, setEditing] = useState<
    | { isNew: false; item: Item }
    | { isNew: true; item: object; draft: number }
    | null
  >(null);
  const [complaints, setComplaints] = useState<{
    [key: string]: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(
    undefined
  );
  const loginManager = useLoginManager();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const {
    listColumns,
    listActions,
    resource,
    title,
    targetName,
    icon,
    makeEmptyItem,
    editorProperties,
    enableNewItem = true,
    children
  } = props;

  // The page is in the URL and loaded by the route
  const search: PageSearch = useSearch({ strict: false });
  const page = search.page ?? 1;
  const limit = search.limit ?? defaultLimit;
  const { data, isFetching } = useSuspenseQuery(
    adminPageQuery<Item>(resource.endPoint, { page, limit })
  );
  const changePage = (newSearch: PageSearch) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...newSearch }) });

  const target = editing && !editing.isNew ? editing.item : null;
  const targetId = target ? String(target[resource.primaryKey]) : null;
  const targetTitle = target ? (targetName?.(target) ?? targetId) : null;

  const handleEditStart = useCallback((index: number, item: Item) => {
    setEditing({ isNew: false, item });
    setErrorMessage(undefined);
    setComplaints({});
  }, []);

  const grid = useMemo(() => {
    return (props: { value: Item[]; active?: Item }) => (
      <DataGrid
        value={props.value}
        columns={listColumns}
        label={title}
        actions={listActions}
        className={styles.list}
        itemPrimaryKey={resource.primaryKey}
        onItemClick={handleEditStart}
        active={props.active}
      />
    );
  }, [listColumns, listActions, title, handleEditStart, resource.primaryKey]);

  const commitItem = async (item: Record<string, unknown>) => {
    const url =
      targetId === null
        ? resource.endPoint
        : resource.endPoint + '/' + encodeURIComponent(targetId);

    if (target && resource.primaryKey in item) {
      item = { ...item };
      delete item[resource.primaryKey];
    }

    const args = {
      method: target ? 'patch' : 'post',
      // New groups also need initial values for permissions edited separately.
      data: editing?.isNew ? { ...editing.item, ...item } : item,
      handleErrors: [400]
    };
    try {
      await api(url, args);
      setEditing(null);
      // Also refreshes the lists for choosing from
      await queryClient.invalidateQueries({ queryKey: [resource.endPoint] });
      loginManager.refreshUserInfo(true); // Full user data refresh
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || err.message);
      setComplaints(complaintsFromIssues(err.response?.data?.issues));
    }
  };

  const handleCancelClick = () => {
    setEditing(null);
    setComplaints({});
    setErrorMessage(undefined);
  };

  const handleCreateItemClick = () => {
    const item = makeEmptyItem();
    // Repeated creation must also reset editors with their own drafts.
    setEditing(prev => ({
      isNew: true,
      item,
      draft: prev?.isNew ? prev.draft + 1 : 0
    }));
    setErrorMessage(undefined);
    setComplaints({});
  };

  return (
    <AdminContainer title={title} icon={icon} className="admin-editor">
      <ResultsView
        items={data.items as Item[]}
        totalItems={data.totalItems}
        page={page}
        limit={limit}
        onPageChange={page => changePage({ page: page > 1 ? page : undefined })}
        onLimitChange={limit =>
          changePage({
            page: undefined,
            limit: limit !== defaultLimit ? limit : undefined
          })
        }
        busy={isFetching}
        dataView={grid}
        active={target ?? undefined}
      />
      {enableNewItem && (
        <p className={u.textRight}>
          <Button
            icon="material-add"
            variant="primary"
            size="small"
            onClick={handleCreateItemClick}
          >
            Create new
          </Button>
        </p>
      )}
      {editing && (
        <Editor
          key={editing.isNew ? `new:${editing.draft}` : targetId}
          item={editing.item}
          complaints={complaints}
          target={targetTitle}
          properties={editorProperties}
          excludeProperty={target ? resource.primaryKey : undefined}
          onSaveClick={commitItem}
          onCancelClick={handleCancelClick}
          errorMessage={errorMessage}
        />
      )}
      {children}
    </AdminContainer>
  );
};

export default EditorPage;

const pickProperties = (
  item: object,
  properties: any[]
): Record<string, unknown> => {
  // Remove keys not in the editor property list
  const source = item as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const p of properties) {
    if (typeof p === 'object') result[p.key] = source[p.key];
  }
  return result;
};

/**
 * Converts the validation issues returned by the API server
 * (`issues` in a 400 response) into a map from
 * a property name to its error message.
 * Issues not tied to a property (e.g., an unknown property)
 * are omitted; they are shown via the error message.
 */
export const complaintsFromIssues = (
  issues: unknown
): { [key: string]: string } => {
  const result: { [key: string]: string } = {};
  if (!Array.isArray(issues)) return result;
  for (const issue of issues) {
    const key = issue?.path?.[0];
    if (typeof key === 'string' && !(key in result))
      result[key] = String(issue.message);
  }
  return result;
};

const Editor: React.FC<{
  target: string | null;
  properties: PropertyEditorProperties<any>;
  item: object;
  complaints: Record<string, string> | null;
  onSaveClick: (item: Record<string, unknown>) => void;
  onCancelClick: () => void;
  excludeProperty?: string;
  errorMessage?: string;
}> = props => {
  const {
    target,
    properties,
    item,
    complaints,
    onSaveClick = () => {},
    onCancelClick = () => {},
    excludeProperty,
    errorMessage
  } = props;

  const [currentData, setCurrentData] = useState(() =>
    pickProperties(item, properties)
  );

  useEffect(() => {
    setCurrentData(pickProperties(item, properties));
  }, [properties, item]);

  const [validity, setValidity] = useState<Record<string, boolean>>({});
  const invalid = Object.values(validity).includes(false);
  const handleSave = () => {
    if (!invalid) onSaveClick(currentData);
  };

  const filteredProperties = (targetProperties: any) =>
    targetProperties.filter(
      (p: any) => !excludeProperty || excludeProperty !== p.key
    );

  return (
    <Panel variant="primary">
      <PanelHeader>
        {target ? (
          <span>
            Updating: <strong>{target}</strong>
          </span>
        ) : (
          'Creating new item'
        )}
      </PanelHeader>
      <PanelBody>
        <PropertyEditor
          value={currentData}
          complaints={complaints ?? undefined}
          properties={filteredProperties(properties)}
          onChange={setCurrentData}
          onValidate={(key, valid) =>
            setValidity(prev => ({ ...prev, [key]: valid }))
          }
        />
        {errorMessage && (
          <>
            <hr />
            <Alert variant="danger">
              <strong>Error:</strong> {errorMessage}
            </Alert>
          </>
        )}
      </PanelBody>
      <PanelFooter className={u.textCenter}>
        <Button variant="link" onClick={onCancelClick}>
          Cancel
        </Button>
        <Button variant="primary" disabled={invalid} onClick={handleSave}>
          Save
        </Button>
      </PanelFooter>
    </Panel>
  );
};
