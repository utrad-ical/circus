import MyListStar from '#components/MyListStar.tsx';
import {
  sameSeriesConfiguration,
  type CaseSearchItem,
  type CaseTags,
  type RevisionStatus
} from '@utrad-ical/circus-api-schema';
import Badge from '#components/Badge.tsx';
import Button from '#components/Button.tsx';
import LoadingIndicator from '#components/LoadingIndicator.tsx';
import { alert, confirm } from '#components/dialogs.tsx';
import CaseExportModal from '#components/CaseExportModal.tsx';
import Collapser from '#components/Collapser.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import FullSpanContainer from '#components/FullSpanContainer.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import PatientInfoBox from '#components/PatientInfoBox.tsx';
import ProjectDisplay from '#components/ProjectDisplay.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import Tag from '#components/Tag.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import Dialog from '#components/Dialog.tsx';
import { produce } from 'immer';
import React, { useCallback, useEffect, useReducer, useState } from 'react';
import {
  useQueryClient,
  useSuspenseQueries,
  useSuspenseQuery
} from '@tanstack/react-query';
import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { showMessage } from '#utils/messages.ts';
import { useLocalList } from '#utils/searchList.ts';
import { api } from '#utils/api.ts';
import useKeyboardShortcut from '#utils/useKeyboardShortcut.ts';
import { canEditCases, canModerateCases } from '#utils/permissions.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { Project, Tags, Times } from '../search/SearchResultRenderer.tsx';
import { caseQuery, seriesQuery } from '../../queries.ts';
import RevisionEditor from './RevisionEditor.tsx';
import RevisionSelector from './RevisionSelector.tsx';
import SaveModal from './SaveModal.tsx';
import { ShortcutTooltip } from './Shortcut.tsx';
import TagEditor from './TagEditor.tsx';
import caseStoreReducer, * as c from './caseStore.ts';
import type {
  EditingDataLayoutInitializer,
  EditingDataUpdater
} from './revisionData.ts';
import { externalRevisionToInternal, saveRevision } from './revisionData.ts';
import styles from './CaseDetail.module.css';

const pageTransitionMessage = `Are you sure you want to leave?\nIf you leave before saving, your changes will be lost.`;

const dataOf = <T,>(results: { data: T }[]) => results.map(r => r.data);

const CaseDetail: React.FC<{}> = () => {
  const { caseId } = useParams({ from: '/app/case/$caseId' });
  const user = useLoginUser();
  const queryClient = useQueryClient();

  // Loaded by the route; not reloaded while the case is being edited
  const { data: initialCaseData } = useSuspenseQuery({
    ...caseQuery(caseId),
    refetchOnMount: false
  });
  const project = user.accessibleProjects.find(
    p => p.projectId === initialCaseData.projectId
  );
  const canEdit = !!project && canEditCases(project);
  const canChangeSeries =
    !!project &&
    canModerateCases(project) &&
    initialCaseData.domains.length === 1;
  const latestRevision =
    initialCaseData.revisions[initialCaseData.revisions.length - 1];
  const initialSeries = useSuspenseQueries({
    queries: Array.from(
      new Set(latestRevision.series.map(s => s.seriesUid)),
      uid => seriesQuery(uid)
    ),
    combine: dataOf
  });

  // The page is created for each case, so the store is initialized once
  const [caseStore, caseDispatch] = useReducer(
    caseStoreReducer,
    undefined,
    () => {
      if (!project) throw new Error('You do not have access to this project.');
      const seriesData = Object.fromEntries(
        initialSeries.map(series => [series.seriesUid, series])
      );
      const patientInfo = project.roles.includes('viewPersonalInfo')
        ? seriesData[latestRevision.series[0].seriesUid].patientInfo
        : undefined;
      return [
        c.loadInitialCaseData({
          caseData: initialCaseData,
          patientInfo,
          seriesData,
          projectData: project.project
        }),
        c.startLoadRevision({
          revisionIndex: initialCaseData.revisions.length - 1
        })
      ].reduce(caseStoreReducer, c.initialState);
    }
  );

  const { busy, caseData, seriesData, projectData, refreshCounter } = caseStore;
  const editingData = c.current(caseStore);
  // Saving an older revision can also restore its series configuration.
  const revisions = caseData?.revisions;
  const readOnly =
    !canEdit ||
    (!canChangeSeries &&
      !!revisions &&
      !sameSeriesConfiguration(
        revisions[caseStore.editingRevisionIndex].series,
        revisions.at(-1)!.series
      ));

  const [tags, setTags] = useState<string[]>(initialCaseData.tags ?? []);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [activeRelevantCases, setActiveRelevantCases] = useState(
    () => !!caseStore.patientInfo
  );
  const isUpdated = caseStore.currentHistoryIndex > 0;
  const allowed = projectData?.allowedLabelTypes;
  const hasDisallowedLabels =
    !!allowed &&
    !!editingData?.revision.series.some(series =>
      series.labels.some(label => !allowed.includes(label.type))
    );

  // Also warns before reloading or closing the page
  useBlocker({
    shouldBlockFn: () => isUpdated && !window.confirm(pageTransitionMessage),
    enableBeforeUnload: () => isUpdated
  });

  const [f, forceLoadRevision] = useReducer(x => x + 1, 0);
  useEffect(() => {
    caseDispatch(c.setBusy(true));
    const loadRevisionData = async () => {
      if (!caseStore.caseData || caseStore.editingRevisionIndex < 0) return;
      const revision =
        caseStore.caseData.revisions[caseStore.editingRevisionIndex];
      const data = await externalRevisionToInternal(revision);
      caseDispatch(c.loadRevision({ revision: data }));
    };
    loadRevisionData();
  }, [caseStore.caseData, caseStore.editingRevisionIndex, f]);

  const updateEditingData = useCallback<EditingDataUpdater>(
    (updater, tag) => {
      const newData = produce(editingData, updater);
      caseDispatch(c.change({ newData, tag, viewOnly: readOnly }));
    },
    [editingData, readOnly]
  );

  const initEditingDataLayout = useCallback<EditingDataLayoutInitializer>(
    initializer => {
      const newData = produce(editingData, initializer);
      caseDispatch(c.initialLayoutDetermined(newData));
    },
    [editingData]
  );

  if (!caseId) {
    return null;
  }

  const handleRevisionSelect = async (index: number) => {
    if (isUpdated && !(await confirm(pageTransitionMessage))) return;
    caseDispatch(c.startLoadRevision({ revisionIndex: index }));
  };

  const handleTagChange = async (value: string[]) => {
    if (!canEdit) return;
    try {
      await api<unknown, CaseTags>(`cases/${caseData!.caseId}/tags`, {
        method: 'put',
        data: value,
        handleErrors: true
      });
    } catch (err: any) {
      await alert('Error: ' + err.message);
      return;
    }
    setTags(value);
  };

  const handleSaveDialog = async (
    message: string,
    status: RevisionStatus | null
  ) => {
    if (readOnly || hasDisallowedLabels) return;
    const revision = editingData.revision;
    setSaveDialogOpen(false);
    try {
      await saveRevision(caseId, revision, message, status);
      showMessage('Successfully registered a revision.', 'success', {
        short: true
      });
      const caseData = await queryClient.fetchQuery(caseQuery(caseId));
      caseDispatch(
        c.loadRevisions({
          revisions: caseData.revisions,
          revisionIndex: caseData.revisions.length - 1
        })
      );
    } catch (err: any) {
      await alert('Error: ' + err.message);
      throw err;
    }
  };

  const handleMenuBarCommand = async (command: MenuBarCommand) => {
    if (readOnly && command !== 'exportMhd') return;
    switch (command) {
      case 'undo':
        caseDispatch(c.undo());
        break;
      case 'redo':
        caseDispatch(c.redo());
        break;
      case 'revert': {
        if (!(await confirm('Reload the current revision?'))) {
          return;
        }
        forceLoadRevision();
        break;
      }
      case 'save': {
        if (!editingData || hasDisallowedLabels) return;
        setSaveDialogOpen(true);
        break;
      }
      case 'exportMhd': {
        if (!user.downloadVolumeDomains.length) return;
        setExportDialogOpen(true);
      }
    }
  };

  if (!caseData || !projectData || !seriesData || !editingData) {
    return busy ? <LoadingIndicator /> : null;
  }

  return (
    <FullSpanContainer>
      <Collapser title="Case Info" noPadding>
        <div className={styles.caseInfo}>
          {activeRelevantCases ? (
            <DropdownButton
              id="casemenu"
              title={<PatientInfoBox value={caseStore.patientInfo} />}
              noCaret
              disabled={busy}
              className={styles.patientButton}
            >
              <RelevantCases
                currentCaseId={caseId}
                patientId={caseStore.patientInfo?.patientId}
              />
            </DropdownButton>
          ) : (
            <PatientInfoBox value={caseStore.patientInfo} />
          )}
          <ProjectDisplay
            project={projectData}
            projectId={projectData.projectId}
            withName
            withDescription
            size="xl"
          />
          <MyListStar resourceType="clinicalCases" resourceId={caseId} />
          <div className={styles.spacer} />
          <div className={styles.tagList}>
            <b>Tags:</b>
            {tags.map((t: string | number | undefined) => (
              <Tag
                projectId={projectData.projectId}
                tag={!t ? '' : t.toString()}
                key={t}
              />
            ))}
            {tags.length === 0 && <span>(none)</span>}
            {canEdit && (
              <TagEditor
                projectData={projectData}
                value={tags}
                onChange={handleTagChange}
              />
            )}
          </div>
          <div>
            Case: {caseId}
            <br />
            (Create: <TimeDisplay value={caseData.createdAt} />)
          </div>
        </div>
      </Collapser>
      <MenuBar
        readOnly={readOnly}
        caseStore={caseStore}
        onCommand={handleMenuBarCommand}
        onRevisionSelect={handleRevisionSelect}
        isUpdated={isUpdated}
        hasDisallowedLabels={hasDisallowedLabels}
        busy={busy}
      />
      <RevisionEditor
        readOnly={readOnly}
        canChangeSeries={canChangeSeries}
        busy={busy}
        caseDispatch={caseDispatch}
        editingData={editingData}
        seriesData={seriesData}
        projectData={projectData}
        refreshCounter={refreshCounter}
        initEditingDataLayout={initEditingDataLayout}
        updateEditingData={updateEditingData}
      />
      <Dialog open={exportDialogOpen} dismissable={false} size="large">
        <CaseExportModal
          caseIds={[caseId]}
          revisionIndex={caseStore.editingRevisionIndex}
          showStatus={projectData.revisionStatus.enabled}
          onClose={() => setExportDialogOpen(false)}
          revisions={caseStore.caseData!.revisions}
        />
      </Dialog>
      <Dialog open={!readOnly && saveDialogOpen} dismissable={false}>
        <SaveModal
          settings={projectData.revisionStatus}
          revisionHistory={caseData.revisions}
          onHide={() => setSaveDialogOpen(false)}
          onSave={handleSaveDialog}
        />
      </Dialog>
    </FullSpanContainer>
  );
};

export default CaseDetail;

type MenuBarCommand = 'undo' | 'redo' | 'revert' | 'save' | 'exportMhd';

const MenuBar: React.FC<{
  readOnly: boolean;
  caseStore: c.CaseDetailState;
  onCommand: (command: MenuBarCommand) => void;
  onRevisionSelect: (index: number) => Promise<void>;
  isUpdated: boolean;
  hasDisallowedLabels: boolean;
  busy: boolean;
}> = React.memo(props => {
  const {
    readOnly,
    caseStore,
    onCommand,
    onRevisionSelect,
    isUpdated,
    hasDisallowedLabels,
    busy
  } = props;
  const user = useLoginUser();

  useKeyboardShortcut('Ctrl+Z', () => {
    c.canUndo(caseStore) && onCommand('undo');
  });

  useKeyboardShortcut('Ctrl+Shift+Z', () => {
    c.canRedo(caseStore) && onCommand('redo');
  });

  useKeyboardShortcut('Ctrl+S', () => onCommand('save'));

  const unsavedAlertMessage =
    !readOnly && hasDisallowedLabels ? (
      <span className={styles.labelWarning} role="alert">
        Remove or convert the marked labels before saving.
      </span>
    ) : isUpdated ? (
      <>You have unsaved changes&nbsp;</>
    ) : null;

  return (
    <div className={styles.menuBar}>
      <div className={styles.left}>
        Revision:&ensp;
        <RevisionSelector
          revisions={caseStore.caseData!.revisions}
          showStatus={caseStore.projectData!.revisionStatus.enabled}
          selected={caseStore.editingRevisionIndex}
          onSelect={onRevisionSelect}
          disabled={busy}
        />
        {busy && (
          <>
            &ensp;
            <LoadingIndicator delay={500} />
          </>
        )}
      </div>
      <div className={styles.right}>
        {unsavedAlertMessage}
        {readOnly ? (
          <Badge>Read only</Badge>
        ) : (
          <>
            <ShortcutTooltip label="Undo" shortcut="Ctrl+Z">
              <Button
                aria-label="Undo"
                icon="material-skip_previous"
                disabled={!c.canUndo(caseStore) || busy}
                onClick={() => onCommand('undo')}
              />
            </ShortcutTooltip>
            <ShortcutTooltip label="Redo" shortcut="Ctrl+Shift+Z">
              <Button
                aria-label="Redo"
                icon="material-skip_next"
                disabled={!c.canRedo(caseStore) || busy}
                onClick={() => onCommand('redo')}
              />
            </ShortcutTooltip>
            &ensp;
            <ShortcutTooltip label="Save" shortcut="Ctrl+S">
              <Button
                variant="primary"
                onClick={() => onCommand('save')}
                disabled={
                  busy ||
                  hasDisallowedLabels ||
                  !caseStore.caseAttributesAreValid ||
                  caseStore.labelsWithInvalidAttributes.length > 0
                }
                icon="material-download_2"
              >
                Save
              </Button>
            </ShortcutTooltip>
          </>
        )}
        <DropdownButton
          id="submenu"
          variant="link"
          title={<Icon icon="material-menu" />}
          align="end"
          noCaret
          disabled={busy}
        >
          {!readOnly && (
            <>
              <MenuItem eventKey="1" onSelect={() => onCommand('revert')}>
                <Icon icon="material-close" />
                Revert
              </MenuItem>
              <MenuItem divider />
            </>
          )}
          <MenuItem header>Export</MenuItem>
          <MenuItem
            disabled={!user.downloadVolumeDomains.length}
            onSelect={() => onCommand('exportMhd')}
          >
            <Icon icon="material-file_export" />
            Export as MHD
          </MenuItem>
        </DropdownButton>
      </div>
    </div>
  );
});

const RelevantCases: React.FC<{
  currentCaseId: string;
  patientId: string | undefined;
}> = props => {
  const { currentCaseId, patientId } = props;
  const list = useLocalList<CaseSearchItem>({
    listName: 'relevantCases',
    endPoint: 'cases',
    filter: patientId ? { 'patientInfo.patientId': patientId } : undefined,
    defaultSort: '-updatedAt'
  });

  const RelevantCasesDataView: React.FC<any> = React.memo(props => {
    const { value } = props;
    const columns: DataGridColumnDefinition<any>[] = [
      { caption: 'Project', className: 'project', renderer: Project('xs') },
      {
        caption: 'Create/Update',
        className: 'created-at',
        renderer: Times()
      },
      { caption: 'Tags', className: 'tags', renderer: Tags },
      {
        key: 'action',
        caption: '',
        renderer: ({ value }) =>
          currentCaseId === value.caseId ? null : (
            <Link to="/case/$caseId" params={{ caseId: value.caseId }}>
              <Button icon="circus-case" size="small" variant="primary">
                View
              </Button>
            </Link>
          )
      }
    ];
    return <DataGrid value={value} columns={columns} />;
  });

  return (
    <div className={styles.relevantCases}>
      <div>Showing cases from the same patient</div>
      <SearchResultsView
        list={list}
        primaryKey="caseId"
        dataView={RelevantCasesDataView}
      />
    </div>
  );
};
