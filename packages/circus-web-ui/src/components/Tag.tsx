import React from 'react';
import classnames from 'classnames';
import useLoginUser from '#utils/useLoginUser.ts';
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
  const style = { '--tag-color': color || '#f00' } as React.CSSProperties;
  return (
    <span
      className={classnames(styles.tag, outlined && styles.outlined)}
      style={style}
    >
      {name}
    </span>
  );
});

const defaultTagColor = '#ffffff';

/**
 * Displays a tag with a project ID and a tag name.
 */
const Tag: React.FC<{
  projectId: string;
  tag: string;
}> = React.memo(props => {
  const user = useLoginUser()!;
  const { projectId, tag } = props;
  const project = user.accessibleProjects.find(p => p.projectId === projectId);
  const color = project
    ? (project.project.tags.find(t => t.name === tag)?.color ?? defaultTagColor)
    : defaultTagColor;
  return <PhysicalTag color={color} name={tag} />;
});

export const TagList: React.FC<{
  projectId: string;
  tags: string[];
}> = React.memo(props => {
  const user = useLoginUser()!;
  const { projectId, tags } = props;
  const project = user.accessibleProjects.find(p => p.projectId === projectId);
  return (
    <span className={styles.tagList}>
      {tags.map(tag => {
        const color = project
          ? (project.project.tags.find(t => t.name === tag)?.color ??
            defaultTagColor)
          : defaultTagColor;
        return <PhysicalTag key={tag} name={tag} color={color} />;
      })}
    </span>
  );
});

export default Tag;
