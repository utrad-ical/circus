import { parseCaseTags } from '../utils/commander-utils.ts';
import { create } from '../utils/api.ts';
import { type CaseCreate, caseCreated } from '@utrad-ical/circus-api-schema';
import getCreationInputs from '../utils/getCreationInputs.ts';
import type { CommandAction } from './CommandAction.ts';

interface Options {
  project?: string;
  tags?: string;
}

const action: CommandAction = deps => {
  return async (args: string[], { project, tags }: Options) => {
    const tagNames =
      tags === undefined ? undefined : parseCaseTags(tags.split(','));
    const input = await getCreationInputs(deps, args, {
      target: project,
      option: '--project',
      label: 'Project',
      submitLabel: 'Create case',
      getTargets: ({ accessibleProjects }) =>
        accessibleProjects
          .filter(({ roles }) => roles.includes('moderate'))
          .map(({ projectId, project }) => ({
            id: projectId,
            name: project.projectName,
            label: `${project.projectName} (${projectId})`
          }))
    });
    if (!input) return;

    const { fetch, targetId, series } = input;
    const request: CaseCreate = {
      projectId: targetId,
      series,
      tags: tagNames
    };
    const { caseId } = await create(fetch, 'cases', request, caseCreated);
    console.log(caseId);
  };
};

export default action;
