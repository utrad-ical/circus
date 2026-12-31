import React from 'react';
import classnames from 'classnames';
import { useAccessibleProject } from '#utils/accessible.ts';
import styles from './Tag.module.css';

/**
 * Displays a tag with a color and a name.
 */
export const PhysicalTag: React.FC<{
  name: string;
  color?: string;
  outlined?: boolean;
}> = React.memo(props => {
  const { name, color, outlined } = props;
  const style = { '--tag-color': color } as React.CSSProperties;
  return (
    <span
      className={classnames(
        styles.tag,
        !color && styles.neutral,
        outlined && styles.outlined
      )}
      style={style}
    >
      {name}
    </span>
  );
});

/**
 * Displays a tag with a project ID and a tag name.
 */
const Tag: React.FC<{
  projectId: string;
  tag: string;
}> = React.memo(props => {
  const { projectId, tag } = props;
  const project = useAccessibleProject(projectId);
  const color = project?.tags.find(t => t.name === tag)?.color;
  return <PhysicalTag color={color} name={tag} />;
});

export const TagList: React.FC<{
  projectId: string;
  tags: string[];
}> = props => {
  const { projectId, tags } = props;
  return (
    <span className={styles.tagList}>
      {tags.map(tag => (
        <Tag key={tag} tag={tag} projectId={projectId} />
      ))}
    </span>
  );
};

export default Tag;
