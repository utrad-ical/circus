import RevisionStatusBadge from '#components/RevisionStatusBadge.tsx';
import { MyListRowButton } from '#components/MyListStar.tsx';
import type {
  CaseSearchItem,
  CaseTagsPatch
} from '@utrad-ical/circus-api-schema';
import {
  ResultActions,
  resultLinkProps,
  ResultName,
  useRememberResults
} from './ResultRow.tsx';
import styles from './SearchResults.module.css';
import { BulkEditMenu, BulkEditRow } from '#components/BulkEditMenu.tsx';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import { confirm } from '#components/dialogs.tsx';
import CaseExportModal from '#components/CaseExportModal.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer,
  RowLinkProps
} from '#components/DataGrid.tsx';
import Dialog, {
  DialogBody,
  DialogFooter,
  DialogHeader
} from '#components/Dialog.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import { CopyableValue, Field, FieldList } from '#components/FieldList.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import SearchResultsView, {
  createResultGrid
} from '#components/SearchResultsView.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import { namedProjectTags } from '#utils/projectTags.ts';
import { PhysicalTag } from '#components/Tag.tsx';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import React, { type FC, useMemo, useState } from 'react';
import {
  invalidateLists,
  type ListState,
  useSelection
} from '#utils/searchList.ts';
import { api } from '#utils/api.ts';
import { apiErrorMessage } from '#utils/apiErrorMessage.ts';
import { showMessage } from '#utils/messages.ts';
import { useAccessibleProject } from '#utils/accessible.ts';
import { canEditCases, canModerateCases } from '#utils/permissions.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { PatientInfo, Tags, Times } from './SearchResultRenderer.tsx';

const ProjectName: DataGridRenderer<CaseSearchItem> = props => {
  const { value } = props;
  const project = useAccessibleProject(value.projectId);
  return (
    <ResultName
      name={project?.projectName ?? value.projectId}
      description={project?.description}
      icon={project?.icon}
    />
  );
};

const CaseStatus: DataGridRenderer<CaseSearchItem> = props => {
  const { value } = props;
  const project = useAccessibleProject(value.projectId);
  if (!project?.revisionStatus.enabled) return null;
  return <RevisionStatusBadge status={value.latestRevision.status} />;
};

const CaseLink = (props: RowLinkProps<CaseSearchItem>) => {
  const { value, className, children } = props;
  const remember = useRememberResults();
  return (
    <Link
      className={className}
      to="/case/$caseId"
      params={{ caseId: value.caseId }}
      {...resultLinkProps(remember)}
    >
      {children}
    </Link>
  );
};

const DeleteCaseDialog = (props: {
  item: CaseSearchItem;
  onClose: () => void;
}) => {
  const { item, onClose } = props;
  const { caseId } = item;
  const project = useAccessibleProject(item.projectId);
  const [force, setForce] = useState(false);
  const queryClient = useQueryClient();
  const search = useSelection('case');
  const myList = useSelection('myCaseList');
  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: () =>
      api(`cases/${encodeURIComponent(caseId)}`, {
        method: 'DELETE',
        params: force ? { force: 1 } : undefined,
        handleErrors: true
      }),
    onSuccess: () => {
      search.deselect([caseId]);
      myList.deselect([caseId]);
      invalidateLists(queryClient, 'cases');
      if (force) invalidateLists(queryClient, 'mylists');
      showMessage('Case deleted.', 'warning', { short: true });
      onClose();
    }
  });
  const message = error && apiErrorMessage(error);
  return (
    <Dialog open onClose={onClose} dismissable={!isPending}>
      <DialogHeader>
        <Icon icon="material-delete" /> Delete Case
      </DialogHeader>
      <DialogBody>
        This permanently deletes the case and all its revisions. The original
        DICOM images will be kept.
        <FieldList className={styles.summary}>
          <Field label="Project">
            {project?.projectName ?? item.projectId}
          </Field>
          <Field label="Patient">
            <PatientInfo value={item} />
          </Field>
          <Field label="Case ID">
            <CopyableValue mono value={caseId} />
          </Field>
          <Field label="Created">
            <TimeDisplay value={item.createdAt} />
          </Field>
          <Field label="Updated">
            <TimeDisplay value={item.updatedAt} />
          </Field>
        </FieldList>
        <label>
          <input
            type="checkbox"
            checked={force}
            disabled={isPending}
            onChange={event => {
              setForce(event.target.checked);
              reset();
            }}
          />{' '}
          Force deletion and remove this case from all users&apos; My Lists
        </label>
        {message && (
          <Alert variant="danger" className={styles.notice}>
            {message === "This case is in someone's my list."
              ? 'This case is in a My List. To delete it, check the box above and try again.'
              : message}
          </Alert>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="link" disabled={isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" disabled={isPending} onClick={() => mutate()}>
          Delete
        </Button>
      </DialogFooter>
    </Dialog>
  );
};

const CaseActions: DataGridRenderer<CaseSearchItem> = props => {
  const { value } = props;
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const project = useLoginUser().accessibleProjects.find(
    p => p.projectId === value.projectId
  );
  const remaining = value.tags.length - 2;
  return (
    <>
      {remaining > 0 && (
        <Button
          className={styles.toggleTags}
          size="xsmall"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Less' : '+' + remaining}
        </Button>
      )}
      <MyListRowButton
        resourceType="clinicalCases"
        resourceId={value.caseId}
        myListIds={value.myListIds}
      />
      <ResultActions
        ids={{ 'Case ID': value.caseId }}
        afterIds={
          project &&
          canModerateCases(project) && (
            <MenuItem danger onClick={() => setDeleting(true)}>
              <Icon icon="material-delete" size="sm" /> Delete Case
            </MenuItem>
          )
        }
      />
      {deleting && (
        <DeleteCaseDialog item={value} onClose={() => setDeleting(false)} />
      )}
    </>
  );
};

const columns: DataGridColumnDefinition<CaseSearchItem>[] = [
  {
    caption: 'Project',
    className: styles.project,
    renderer: ProjectName,
    width: 'minmax(0, 1.15fr)'
  },
  {
    caption: 'Patient',
    className: styles.patient,
    renderer: PatientInfo,
    width: 'minmax(0, 1.7fr)'
  },
  {
    caption: 'Create/Update',
    className: styles.times,
    renderer: Times(),
    width: '10em'
  },
  {
    caption: 'Status',
    renderer: CaseStatus,
    className: styles.status,
    width: '6.25em'
  },
  {
    caption: 'Tags',
    className: styles.tags,
    renderer: Tags,
    width: 'minmax(0, 1fr)'
  }
];

const grid = createResultGrid<CaseSearchItem>('caseId', {
  className: styles.cases,
  label: 'Cases',
  rowLink: CaseLink,
  actions: CaseActions,
  columns
});

const { sortOptions } = searchPages.case;

const CaseSearchResultsView: FC<{
  list: ListState<CaseSearchItem>;
  refreshable?: boolean;
}> = props => {
  const { list, refreshable = true } = props;
  const { selected, selectedItems, changeItems } = useSelection<CaseSearchItem>(
    list.listName
  );
  const user = useLoginUser();
  const { accessibleProjects } = user;
  const queryClient = useQueryClient();
  const [showExportModal, setShowExportModal] = useState(false);

  const canEditTags = selectedItems.every(item =>
    accessibleProjects.some(
      p => p.projectId === item.projectId && canEditCases(p)
    )
  );
  const availableTags = useMemo(() => {
    const projectIds = Array.from(
      new Set(selectedItems.map(item => item.projectId)).values()
    );
    return Array.from(
      new Map(
        namedProjectTags(
          projectIds.flatMap(
            pid =>
              accessibleProjects.find(p => p.projectId === pid)?.project.tags ??
              []
          )
        ).map(tag => [tag.name, tag])
      ).values()
    );
  }, [accessibleProjects, selectedItems]);

  const handleSetTags = async (
    op: 'add' | 'remove' | 'clear',
    tag?: string
  ) => {
    if (!canEditTags) return;
    if (
      op === 'clear' &&
      !(await confirm('Do you really want to clear all tags?'))
    )
      return;
    await api<unknown, CaseTagsPatch>('cases/tags', {
      method: 'patch',
      data: {
        operation: op === 'clear' ? 'set' : op,
        caseIds: selected,
        tags: op === 'clear' ? [] : [tag!]
      }
    });
    // Also those selected in other pages, which are not loaded again
    changeItems(item => ({
      ...item,
      tags:
        op === 'clear'
          ? []
          : op === 'add'
            ? [...new Set([...item.tags, tag!])]
            : item.tags.filter(t => t !== tag)
    }));
    invalidateLists(queryClient, 'cases');
  };

  const handleExportMhd = () => {
    if (!user.downloadVolumeDomains.length) return;
    setShowExportModal(true);
  };

  return (
    <SearchResultsView
      list={list}
      {...grid}
      sortOptions={sortOptions}
      refreshable={refreshable}
    >
      {selected.length > 0 && (
        <>
          <BulkEditMenu
            id="case-tags-dropdown"
            disabled={!canEditTags}
            label="Tags"
            icon="material-sell"
            count={selected.length}
          >
            {availableTags.map(tag => {
              const count = selectedItems.filter(item =>
                item.tags.includes(tag.name)
              ).length;
              return (
                <BulkEditRow
                  key={tag.name}
                  addLabel={`Add tag ${tag.name}`}
                  removeLabel={`Remove tag ${tag.name}`}
                  disableAdd={count === selected.length}
                  disableRemove={count === 0}
                  onChange={operation => handleSetTags(operation, tag.name)}
                >
                  <PhysicalTag name={tag.name} color={tag.color} />
                </BulkEditRow>
              );
            })}
            {availableTags.length > 0 && <MenuItem divider />}
            <MenuItem onClick={() => handleSetTags('clear')}>
              Clear all tags
            </MenuItem>
          </BulkEditMenu>
          <MyListDropdown resourceType="clinicalCases" list={list} />
          <DropdownButton
            id="case-export-dropdown"
            size="small"
            title={<Icon icon="material-more_horiz" />}
          >
            <MenuItem
              eventKey="mhd"
              onSelect={handleExportMhd}
              disabled={!user.downloadVolumeDomains.length}
            >
              Export as MHD
            </MenuItem>
          </DropdownButton>
        </>
      )}
      <Dialog open={showExportModal} dismissable={false} size="large">
        <CaseExportModal
          caseIds={selected}
          onClose={() => setShowExportModal(false)}
        />
      </Dialog>
      {selected.length > 0 && <> {selected.length} selected</>}
    </SearchResultsView>
  );
};

export default CaseSearchResultsView;
