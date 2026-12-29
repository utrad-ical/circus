import { namedProjectTags } from '#utils/projectTags.ts';
import type { CaseCreate, CaseCreated } from '@utrad-ical/circus-api-schema';
import u from '#components/utilities.module.css';
import Alert from '#components/Alert.tsx';
import Button from '#components/Button.tsx';
import Icon from '#components/Icon.tsx';
import MultiTagSelect from '#components/MultiTagSelect.tsx';
import ProjectSelector from '#components/ProjectSelector.tsx';
import type { SeriesEntry } from '#components/SeriesSelector.tsx';
import SeriesSelector from '#components/SeriesSelector.tsx';
import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { api } from '#utils/api.ts';
import { canModerateCases } from '#utils/permissions.ts';
import useLoginUser from '#utils/useLoginUser.ts';

const CreateNewCase: React.FC<{}> = props => {
  const user = useLoginUser()!;
  const availableProjects = useMemo(
    () => user.accessibleProjects.filter(canModerateCases),
    [user]
  );
  const [selectedProject, setSelectedProject] = useState(
    availableProjects[0] && availableProjects[0].projectId
  );
  const { seriesUid } = useParams({ from: '/app/new-case/$seriesUid' });
  const [selectedSeries, setSelectedSeries] = useState<SeriesEntry[]>(() => [
    { seriesUid, partialVolumeDescriptor: 'auto' }
  ]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const navigate = useNavigate();

  const handleProjectSelect = (projectId: string) => {
    const prj = user.accessibleProjects.find(p => p.projectId === projectId)!;
    const newTags = selectedTags.filter(t =>
      prj.project.tags.find(tt => tt.name === t)
    );
    setSelectedProject(projectId);
    setSelectedTags(newTags);
  };

  const handleCreate = async () => {
    const res = await api<CaseCreated, CaseCreate>('cases', {
      method: 'post',
      data: {
        projectId: selectedProject,
        tags: selectedTags,
        series: selectedSeries
      }
    });
    if (res.caseId) {
      navigate({ to: '/case/$caseId', params: { caseId: res.caseId } });
    }
  };

  const canCreate = selectedSeries.length;

  if (!availableProjects.length) {
    return (
      <Alert variant="danger">
        You do not have permission to create cases in any project.
      </Alert>
    );
  }

  const prj = availableProjects.find(p => p.projectId === selectedProject);
  if (!prj)
    return (
      <Alert variant="danger">
        You can no longer create cases in this project.
      </Alert>
    );
  const tags = namedProjectTags(prj.project.tags);

  return (
    <div>
      <h1>
        <Icon icon="circus-case" />
        New Case
      </h1>
      <SeriesSelector
        sameDomain
        value={selectedSeries}
        onChange={setSelectedSeries}
      />
      <div>
        Project:&ensp;
        <ProjectSelector
          projects={availableProjects}
          value={selectedProject}
          onChange={handleProjectSelect}
        />
        &ensp; Tags:&ensp;
        <MultiTagSelect
          tags={tags}
          value={selectedTags}
          onChange={setSelectedTags}
        />
      </div>
      <div className={u.textRight}>
        <Button
          disabled={!canCreate}
          icon="circus-case"
          variant="primary"
          onClick={handleCreate}
        >
          Create case for <b>{prj.project.projectName}</b>
        </Button>
      </div>
    </div>
  );
};

export default CreateNewCase;
