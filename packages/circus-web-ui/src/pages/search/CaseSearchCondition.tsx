import { caseSearchFields } from '@utrad-ical/circus-api-schema/searchQuery';
import React, { type FC, useMemo } from 'react';
import { namedProjectTags } from '#utils/projectTags.ts';
import { caseUiFields } from '#utils/searchFields.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import SearchPanel from './SearchPanel.tsx';

const CaseSearchCondition: FC = () => {
  const { accessibleProjects } = useLoginUser()!;
  const fields = useMemo(() => {
    const projects = Object.fromEntries(
      accessibleProjects.map(p => [p.projectId, p.project.projectName])
    );
    const tags = new Set(
      accessibleProjects.flatMap(p =>
        namedProjectTags(p.project.tags).map(t => t.name)
      )
    );
    return caseUiFields(projects, [...tags]);
  }, [accessibleProjects]);
  return (
    <SearchPanel
      searchName="case"
      resource={{ endPoint: 'cases', primaryKey: 'caseId' }}
      defaultSort='{"createdAt":-1}'
      fields={fields}
      schemaFields={caseSearchFields}
    />
  );
};

export default CaseSearchCondition;
