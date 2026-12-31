import type { Project } from '@utrad-ical/circus-api-schema';

// Only common definitions can be added. All assigned tags can be removed.
export const caseTagOptions = (projects: Project[], assigned: string[]) => {
  const remaining = new Set(assigned);
  const common = (projects[0]?.tags ?? []).filter(tag =>
    projects.every(project => project.tags.some(t => t.name === tag.name))
  );
  for (const tag of common) remaining.delete(tag.name);
  return [
    ...common.map(tag => ({ ...tag, canAdd: true })),
    ...Array.from(remaining, name => ({
      name,
      color: undefined,
      canAdd: false
    }))
  ];
};
