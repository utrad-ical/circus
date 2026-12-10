import type {
  CaseSearchItem,
  CaseTagsPatch
} from '@utrad-ical/circus-api-schema';
import u from '#components/utilities.module.css';
import Button from '#components/Button.tsx';
import { confirm } from '#components/dialogs.tsx';
import CaseExportModal from '#components/CaseExportModal.tsx';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import Dialog from '#components/Dialog.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView, {
  makeSortOptions,
  ResultIdsContext,
  patientInfoSearchOptions
} from '#components/SearchResultsView.tsx';
import { namedProjectTags } from '#utils/projectTags.ts';
import { PhysicalTag } from '#components/Tag.tsx';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useSetAtom } from 'jotai';
import React, { useContext, useMemo, useState } from 'react';
import {
  invalidateLists,
  type ListState,
  nextPreviousListAtom,
  useSelection
} from '#utils/searchList.ts';
import { api } from '#utils/api.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import {
  CaseId,
  PatientInfo,
  Project,
  Tags,
  Times
} from './SearchResultRenderer.tsx';

const Operation: React.FC<{
  value: CaseSearchItem;
}> = props => {
  const item = props.value;
  const ids = useContext(ResultIdsContext);
  const setNextPreviousList = useSetAtom(nextPreviousListAtom);
  const handleClick = () => setNextPreviousList(ids);

  return (
    <div className="register">
      <Link to="/case/$caseId" params={{ caseId: item.caseId }}>
        <Button
          icon="circus-case"
          size="small"
          variant="primary"
          onClick={handleClick}
        >
          View
        </Button>
      </Link>
    </div>
  );
};

const columns: DataGridColumnDefinition<CaseSearchItem>[] = [
  { caption: 'Project', className: 'project', renderer: Project() },
  { caption: 'Patient', className: 'patient', renderer: PatientInfo },
  { caption: 'Case ID', className: 'caseId', renderer: CaseId },
  { caption: 'Create/Update', className: 'created-at', renderer: Times() },
  { caption: 'Tags', className: 'tags', renderer: Tags },
  { caption: '', className: u.textRight, renderer: Operation }
];

const DataView: React.FC<{
  value: CaseSearchItem[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
}> = props => {
  const { value, selected, onSelectionChange } = props;

  return (
    <DataGrid
      className="case-search-result"
      itemPrimaryKey="caseId"
      columns={columns}
      value={value}
      itemSelectable={true}
      selectedItems={selected}
      onSelectionChange={onSelectionChange}
    />
  );
};

const sortOptions = makeSortOptions({
  createdAt: 'case create time',
  updatedAt: 'case updated time',
  projectId: 'project',
  ...patientInfoSearchOptions
});

const CaseSearchResultsView: React.FC<{
  list: ListState<CaseSearchItem>;
  refreshable?: boolean;
}> = props => {
  const { list, refreshable = true } = props;
  const { selected, selectedItems, changeItems } = useSelection<CaseSearchItem>(
    list.listName
  );
  const { accessibleProjects } = useLoginUser()!;
  const user = useLoginUser();
  const queryClient = useQueryClient();
  const [showExportModal, setShowExportModal] = useState(false);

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
    if (!user.globalPrivileges.includes('downloadVolume')) return;
    setShowExportModal(true);
  };

  return (
    <SearchResultsView
      list={list}
      primaryKey="caseId"
      sortOptions={sortOptions}
      dataView={DataView}
      refreshable={refreshable}
    >
      {selected.length > 0 && (
        <>
          <DropdownButton
            id="case-tags-dropdown"
            size="small"
            title={<Icon icon="material-sell" />}
          >
            {availableTags.map(tag => {
              const count = selectedItems.filter(item =>
                item.tags.includes(tag.name)
              ).length;
              return (
                <MenuItem key={tag.name}>
                  <Button
                    size="xsmall"
                    icon="material-add"
                    onClick={() => handleSetTags('add', tag.name)}
                    disabled={count === selected.length}
                  />
                  &thinsp;
                  <Button
                    size="xsmall"
                    icon="material-close"
                    onClick={() => handleSetTags('remove', tag.name)}
                    disabled={count === 0}
                  />
                  &nbsp;
                  <PhysicalTag name={tag.name} color={tag.color} />
                </MenuItem>
              );
            })}
            <MenuItem onClick={() => handleSetTags('clear')}>
              Clear all tags
            </MenuItem>
          </DropdownButton>
          <MyListDropdown
            resourceType="clinicalCases"
            resourceIds={selected}
            list={list}
          />
          <DropdownButton
            id="case-export-dropdown"
            size="small"
            title={<Icon icon="material-more_horiz" />}
          >
            <MenuItem
              eventKey="mhd"
              onSelect={handleExportMhd}
              disabled={!user.globalPrivileges.includes('downloadVolume')}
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
