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
import Button from '#components/Button.tsx';
import { confirm } from '#components/dialogs.tsx';
import CaseExportModal from '#components/CaseExportModal.tsx';
import type {
  DataGridColumnDefinition,
  DataGridRenderer,
  RowLinkProps
} from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import Dialog from '#components/Dialog.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import MyListDropdown from '#components/MyListDropdown.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import { searchPages } from '#utils/searchPresets.ts';
import { namedProjectTags } from '#utils/projectTags.ts';
import { PhysicalTag } from '#components/Tag.tsx';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import React, { type FC, useMemo, useState } from 'react';
import {
  invalidateLists,
  type ListState,
  useSelection
} from '#utils/searchList.ts';
import { api } from '#utils/api.ts';
import { useAccessibleProject } from '#utils/accessible.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { PatientInfo, Tags, Times } from './SearchResultRenderer.tsx';

const ProjectName: DataGridRenderer<CaseSearchItem> = ({ value }) => {
  const project = useAccessibleProject(value.projectId);
  return (
    <ResultName
      name={project?.projectName ?? value.projectId}
      description={project?.description}
      icon={project?.icon}
    />
  );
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

const CaseActions: DataGridRenderer<CaseSearchItem> = ({ value }) => {
  const [expanded, setExpanded] = useState(false);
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
      <ResultActions ids={{ 'Case ID': value.caseId }} />
    </>
  );
};

const columns: DataGridColumnDefinition<CaseSearchItem>[] = [
  {
    caption: 'Project',
    className: styles.project,
    renderer: ProjectName,
    width: '25%'
  },
  {
    caption: 'Patient',
    className: styles.patient,
    renderer: PatientInfo,
    width: '37%'
  },
  {
    caption: 'Create/Update',
    className: styles.times,
    renderer: Times(),
    width: '10em'
  },
  {
    caption: 'Tags',
    className: styles.tags,
    renderer: Tags,
    width: 'minmax(0, 1fr)'
  }
];

const DataView: FC<{
  value: CaseSearchItem[];
  selected: string[];
  onSelectionChange: (id: string, isSelected: boolean) => void;
}> = props => {
  const { value, selected, onSelectionChange } = props;

  return (
    <DataGrid
      className={styles.cases}
      label="Cases"
      rowLink={CaseLink}
      actions={CaseActions}
      itemPrimaryKey="caseId"
      columns={columns}
      value={value}
      itemSelectable={true}
      selectedItems={selected}
      onSelectionChange={onSelectionChange}
    />
  );
};

const { sortOptions } = searchPages.case;

const CaseSearchResultsView: FC<{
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
