import React from 'react';
import MultiSelect from '#components/MultiSelect.tsx';
import type { Project } from '@utrad-ical/circus-api-schema';
import { PhysicalTag } from './Tag.tsx';

const MultiTagSelect: React.FC<{
  tags: Project['tags'];
  value: string[];
  onChange: (value: string[]) => void;
}> = props => {
  const { value, onChange, tags } = props;

  const options = Object.create(null);
  tags.forEach(tag => {
    options[tag.name] = {
      caption: <PhysicalTag name={tag.name} color={tag.color} />
    };
  });

  return <MultiSelect value={value} onChange={onChange} options={options} />;
};

export default MultiTagSelect;
