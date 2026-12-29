import DropdownButton from '#components/DropdownButton.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import React, { type FC } from 'react';
import type { LabelType } from '../labelData.ts';
import type { ProcessorType } from './processor-types.ts';
import { processors, processorTypes } from './processor-types.ts';

const ProcessorDropdown: FC<{
  activeLabelType: LabelType | undefined;
  canCreateLabel: boolean;
  onSelect: (key: ProcessorType) => void;
}> = props => {
  const { activeLabelType, canCreateLabel, onSelect } = props;
  return (
    <DropdownButton
      onSelect={type => onSelect(type as ProcessorType)}
      size="xsmall"
      title={<Icon icon="material-more_horiz" />}
      align="end"
      noCaret
    >
      {processorTypes.map(type => {
        return (
          <MenuItem
            key={type}
            eventKey={type}
            disabled={
              !activeLabelType ||
              !processors[type].labelType.includes(activeLabelType) ||
              (!canCreateLabel && type !== 'section')
            }
          >
            {processors[type].caption}
          </MenuItem>
        );
      })}
    </DropdownButton>
  );
};

export default ProcessorDropdown;
