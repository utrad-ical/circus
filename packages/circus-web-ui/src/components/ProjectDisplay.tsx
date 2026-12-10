import type { Project } from '@utrad-ical/circus-api-schema';
import React from 'react';
import IconDisplay from '#components/IconDisplay.tsx';
import u from '#components/utilities.module.css';

/**
 * Shows a project; its ID if the project is not available.
 */
const ProjectDisplay: React.FC<{
  project: Project | undefined;
  projectId: string;
  withName: boolean;
  withDescription?: boolean;
  size?: string;
  [key: string]: any;
}> = props => {
  const {
    project,
    projectId,
    withName,
    withDescription,
    size = 'lg',
    ...rest
  } = props;

  if (!project) return <span className={u.muted}>{projectId}</span>;

  return (
    <IconDisplay
      toolTip={withDescription ? undefined : project.description}
      icon={project.icon}
      title={withName && project.projectName}
      description={withDescription && project.description}
      size={size}
      {...rest}
    />
  );
};

export default ProjectDisplay;
