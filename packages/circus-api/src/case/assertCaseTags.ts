import type { Project } from '@utrad-ical/circus-api-schema';
import { httpError } from '../middleware/errorHandler.ts';

// Removing a project tag does not remove it from existing cases.
export const assertCaseTags = (
  project: Pick<Project, 'projectName' | 'tags'>,
  tags: string[],
  existing: string[] = []
) => {
  for (const name of tags) {
    if (existing.includes(name)) continue;
    if (!project.tags.some(tag => tag.name === name))
      throw httpError(
        400,
        `Tag "${name}" is not defined in project "${project.projectName}".`
      );
  }
};
