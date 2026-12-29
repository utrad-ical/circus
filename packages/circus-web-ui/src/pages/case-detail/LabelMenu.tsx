import { editableLabelType, type Project } from '@utrad-ical/circus-api-schema';
import Button, { type ButtonProps } from '#components/Button.tsx';
import { ColorPalette } from '#components/ColorPicker.tsx';
import Dialog from '#components/Dialog.tsx';
import { ActionPopover, NameEditor } from '#components/ActionPopover.tsx';
import { alert } from '#components/dialogs.tsx';
import Slider from '#components/Slider.tsx';
import generateUniqueId from '#utils/generateUniqueId.ts';
import type { Viewer } from '@utrad-ical/circus-rs';
import type { DicomVolumeMetadata } from '@utrad-ical/circus-rs';
import type { OrientationString } from '@utrad-ical/circus-rs';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import PopoverButton from '#components/PopoverButton.tsx';
import SplitButton from '#components/SplitButton.tsx';
import React, { useState } from 'react';
import useKeyboardShortcut from '#utils/useKeyboardShortcut.ts';
import useLocalPreference from '#utils/useLocalPreference.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { defaultLabelColors } from '../../labelColors.ts';
import * as c from './caseStore.ts';
import createCurrentLabelsUpdator from './createCurrentLabelsUpdator.ts';
import { ShortcutTooltip } from './Shortcut.tsx';
import styles from './LabelMenu.module.css';
import type {
  InternalLabel,
  InternalLabelData,
  LabelAppearance,
  LabelType
} from './labelData.ts';
import { createNewLabelData, labelTypes } from './labelData.ts';
import type {
  ProcessorProgress,
  ProcessorType
} from './processors/processor-types.ts';
import { processors } from './processors/processor-types.ts';
import ProcessorDropdown from './processors/ProcessorDropdown.tsx';
import ProcessorModal from './processors/ProcessorModal.tsx';
import type { EditingData, EditingDataUpdater } from './revisionData.ts';

type LabelCommand = 'remove' | 'convertType' | 'reveal' | 'toggleHideAllLabels';

type ProcessorState = {
  type: null | ProcessorType;
  showModal: boolean;
  progress: null | ProcessorProgress;
};

const LabelMenu: React.FC<{
  allowedLabelTypes: Project['allowedLabelTypes'];
  editingData: EditingData;
  onReveal: () => void;
  updateEditingData: EditingDataUpdater;
  caseDispatch: React.Dispatch<c.CaseDetailAction>;
  viewers: { [index: string]: Viewer };
  disabled?: boolean;
  readOnly: boolean;
  metadata: (DicomVolumeMetadata | undefined)[];
}> = props => {
  const {
    allowedLabelTypes,
    editingData,
    onReveal,
    updateEditingData,
    caseDispatch,
    viewers,
    disabled,
    readOnly,
    metadata
  } = props;

  const [processorState, setProcessorState] = useState<ProcessorState>({
    type: null,
    showModal: false,
    progress: null
  });

  const loginUser = useLoginUser();
  const initialAlpha = loginUser.preferences.initailAlphaForNewLabels ?? 1;
  const labelColors =
    !loginUser.preferences.labelColors ||
    loginUser.preferences.labelColors.useDefault
      ? defaultLabelColors
      : (loginUser.preferences.labelColors.customColors ?? defaultLabelColors);

  const { revision, activeLabelIndex, activeSeriesIndex } = editingData;
  const activeSeriesMetadata = metadata[activeSeriesIndex];
  const activeSeries = revision.series[activeSeriesIndex];
  const activeLabel =
    activeLabelIndex >= 0 ? activeSeries.labels[activeLabelIndex] : null;

  const [defaultNewLabelType, setDefaultLabelType] =
    useLocalPreference<LabelType>('defaultLabelType', 'voxel');
  const allowed = allowedLabelTypes ?? editableLabelType.options;
  const is3D = activeSeriesMetadata?.mode === '3d';
  const available = allowed.filter(type => is3D || labelTypes[type].allow2D);
  const newLabelType = available.includes(defaultNewLabelType)
    ? defaultNewLabelType
    : !is3D && available.includes('ruler')
      ? 'ruler'
      : available[0];
  const conversion = activeLabel && labelTypes[activeLabel.type].canConvertTo;
  const canConvert = conversion && allowed.includes(conversion);

  const updateCurrentLabels = createCurrentLabelsUpdator(
    editingData,
    updateEditingData
  );

  const handleProcessorSelect = (type: ProcessorType) => {
    if (processors[type].settingsModal) {
      setProcessorState(s => ({ ...s, type, showModal: true }));
    } else {
      executeProcessor(type)(null); // no modal, executes right away
    }
  };

  const executeProcessor = (type: null | ProcessorType) => (options: any) => {
    if (!type) return;
    const { processor } = processors[type];

    const selectedLabel =
      editingData.revision.series[activeSeriesIndex].labels[activeLabelIndex];

    const reportProgress = (progress: ProcessorProgress) => {
      setProcessorState(s => ({ ...s, progress }));
      if (progress.finished) {
        setProcessorState({ type: null, showModal: false, progress: null });
      }
    };

    processor(options, {
      editingData,
      updateEditingData,
      selectedLabel,
      reportProgress,
      hints: { labelColors, viewers, seriesMetadata: metadata, initialAlpha }
    });
  };

  const handleHideProcessorModal = () => {
    setProcessorState({ type: null, showModal: false, progress: null });
  };

  const handleCommand = (command: LabelCommand) => {
    if (disabled) return;
    switch (command) {
      case 'remove': {
        updateEditingData(editingData => {
          const series = editingData.revision.series[activeSeriesIndex];
          series.labels.splice(activeLabelIndex, 1);
          if (series.labels.length === 0) {
            editingData.activeLabelIndex = -1;
          } else if (activeLabelIndex >= series.labels.length) {
            editingData.activeLabelIndex = series.labels.length - 1;
          }
        });
        caseDispatch(
          c.validateLabelAttributes({
            key: activeLabel!.temporaryKey,
            valid: true
          })
        );
        break;
      }
      case 'convertType': {
        if (!canConvert) return;
        updateCurrentLabels((labels: InternalLabel[]) => {
          labels[activeLabelIndex].type = conversion;
        });
        break;
      }
      case 'reveal': {
        if (!activeLabel) return;
        onReveal();
        break;
      }
      case 'toggleHideAllLabels': {
        updateEditingData(editingData => {
          editingData.allLabelsHidden = !editingData.allLabelsHidden;
        }, 'hide all labels');
      }
    }
  };

  const handleAppearanceChange = (
    appearance: LabelAppearance,
    hidden: boolean
  ) => {
    updateEditingData(editingData => {
      const label =
        editingData.revision.series[activeSeriesIndex].labels[activeLabelIndex];
      if (label.data.color !== appearance.color)
        label.data.color = appearance.color;
      if (label.data.alpha !== appearance.alpha)
        label.data.alpha = appearance.alpha;
      if (label.hidden !== hidden) label.hidden = hidden;
    }, 'Change appearance');
  };

  const getUniqueLabelName = (name: string) => {
    const nameExists = (name: string) =>
      activeSeries.labels.some(label => label.name === name);
    if (!nameExists(name)) return name;
    for (let index = 2; ; index++) {
      const newName = name + ' ' + index;
      if (!nameExists(newName)) return newName;
    }
  };

  const createNewLabel = (
    type: LabelType,
    viewer: Viewer,
    color = labelColors[0]
  ): InternalLabel => {
    const temporaryKey = generateUniqueId();
    const labelNames: { [key in LabelType]: string } = {
      voxel: 'Voxels',
      ellipsoid: '3D Shape',
      cuboid: '3D Shape',
      ellipse: '2D Shape',
      rectangle: '2D Shape',
      point: 'Point',
      ruler: 'Ruler'
    };
    const name = getUniqueLabelName(labelNames[type]);
    const data = createNewLabelData(
      type,
      { color, alpha: initialAlpha },
      viewer
    ) as InternalLabelData;
    return { temporaryKey, name, ...data, attributes: {}, hidden: false };
  };

  const addLabel = async (type: LabelType) => {
    setDefaultLabelType(type);

    const basic: OrientationString[] = ['axial', 'sagittal', 'coronal'];
    const allowedOrientations: { [key in LabelType]: OrientationString[] } = {
      voxel: basic,
      cuboid: basic,
      ellipsoid: basic,
      ellipse: ['axial'],
      rectangle: ['axial'],
      point: [...basic, 'oblique'],
      ruler: [...basic, 'oblique']
    };

    const viewerId = editingData.activeLayoutKey;

    if (!viewerId) {
      await alert(
        'Select the viewer on which you want to place the new label. ' +
          'Click the header.'
      );
      return;
    }

    const viewState = viewers[viewerId].getState();
    if (!viewState) {
      await alert('View state not initialized.');
      return;
    }

    if (!labelTypes[type].allow2D && viewState.type !== 'mpr') {
      await alert('2D viewer does not support ' + type + ' labels.');
      return;
    }

    const orientation = editingData.layoutItems.find(
      item => item.key === viewerId
    )!.orientation;
    if (allowedOrientations[type].indexOf(orientation) < 0) {
      await alert(
        'The orientation of the selected viewer must be ' +
          allowedOrientations[type].join(' or ') +
          '.'
      );
      return;
    }

    const color = editingData.revision.series[activeSeriesIndex].labels.reduce(
      (colors, label) => {
        if (colors.indexOf(label.data.color) < 0) {
          return colors;
        }
        colors.splice(colors.indexOf(label.data.color), 1);
        return colors.length === 0 ? labelColors.slice() : colors;
      },
      labelColors.slice()
    )[0];

    const newLabel = createNewLabel(type, viewers[viewerId], color);
    updateEditingData(editingData => {
      const labels = editingData.revision.series[activeSeriesIndex].labels;
      labels.push(newLabel);
      editingData.activeLabelIndex = labels.length - 1;
    });
  };

  const toggleAll = (
    <Button
      icon={
        editingData.allLabelsHidden
          ? 'material-visibility'
          : 'material-visibility_off'
      }
      variant="link"
      size="xsmall"
      onClick={() => handleCommand('toggleHideAllLabels')}
    >
      All
    </Button>
  );
  const reveal = (
    <ShortcutIconButton
      shortcut="R"
      size="xsmall"
      aria-label="Reveal in Viewer"
      icon="material-location_on"
      disabled={!activeLabel || disabled}
      onClick={() => handleCommand('reveal')}
    />
  );

  if (readOnly)
    return (
      <div className={styles.buttons}>
        {toggleAll}
        <div className={styles.spacer} />
        {reveal}
        {activeLabel?.type === 'point' && (
          <Button
            size="xsmall"
            disabled={disabled}
            onClick={() => handleProcessorSelect('section')}
          >
            {processors.section.caption}
          </Button>
        )}
      </div>
    );

  return (
    <div className={styles.buttons}>
      <AppearanceEditor
        appearance={
          activeLabel
            ? {
                color: activeLabel.data.color,
                alpha: activeLabel.data.alpha
              }
            : undefined
        }
        hidden={!!activeLabel?.hidden}
        disabled={!activeLabel || disabled}
        onChange={handleAppearanceChange}
        labelColors={labelColors}
      />
      {toggleAll}
      <div className={styles.spacer} />
      {canConvert && (
        <Button
          size="xsmall"
          title={'Convert to ' + conversion}
          icon={labelTypes[conversion].icon}
          disabled={disabled}
          onClick={() => handleCommand('convertType')}
        />
      )}
      <ActionPopover
        key={activeLabel?.temporaryKey}
        size="xsmall"
        title={<Icon icon="material-title" />}
        buttonTitle="Rename"
        aria-label="Rename"
        popupLabel="Rename label"
        disabled={!activeLabel || disabled}
      >
        {activeLabel && (
          <NameEditor
            heading="Label name"
            icon="material-title"
            value={activeLabel.name || ''}
            onSave={name => {
              if (activeLabel.name === name || disabled) return;
              updateCurrentLabels(labels => {
                labels[activeLabelIndex].name = name;
              });
            }}
          />
        )}
      </ActionPopover>
      {reveal}
      <ProcessorDropdown
        activeLabelType={activeLabel?.type}
        canCreateLabel={!!activeLabel && allowed.includes(activeLabel.type)}
        onSelect={handleProcessorSelect}
      />
      <Button
        size="xsmall"
        title="Remove"
        icon="material-delete"
        disabled={!activeLabel || disabled}
        onClick={() => handleCommand('remove')}
      />
      &thinsp;
      <SplitButton
        size="xsmall"
        variant="primary"
        title={
          <span>
            Add {newLabelType && <Icon icon={labelTypes[newLabelType].icon} />}
          </span>
        }
        onClick={() => newLabelType && addLabel(newLabelType)}
        align="end"
        disabled={disabled || !newLabelType}
      >
        {allowed.map(type => (
          <MenuItem
            key={type}
            onSelect={() => addLabel(type)}
            disabled={!available.includes(type)}
          >
            <Icon icon={labelTypes[type].icon} /> Add {type}
          </MenuItem>
        ))}
      </SplitButton>
      <Dialog
        open={processorState.showModal}
        onClose={handleHideProcessorModal}
      >
        {processorState.type && (
          <ProcessorModal
            onHide={handleHideProcessorModal}
            onOkClick={executeProcessor(processorState.type)}
            progress={processorState.progress}
            {...processors[processorState.type!].settingsModal!}
            activeLabelIndex={activeLabelIndex}
            labels={activeSeries.labels}
          />
        )}
      </Dialog>
    </div>
  );
};

export default LabelMenu;

////////////////////////////////////////////////////////////////////////////////

const AppearanceEditor: React.FC<{
  appearance: LabelAppearance | undefined;
  hidden: boolean;
  disabled?: boolean;
  onChange: (appearance: LabelAppearance, hidden: boolean) => void;
  labelColors: string[];
}> = props => {
  const { appearance, hidden, disabled, onChange, labelColors } = props;
  if (disabled || !appearance) {
    return (
      <Button className={styles.colorEditorButton} size="xsmall">
        -
      </Button>
    );
  }

  return (
    <PopoverButton
      title={`${appearance.alpha * 100}%`}
      size="xsmall"
      noCaret
      className={styles.colorEditorButton}
      style={{
        backgroundColor: appearance.color,
        color: `contrast-color(${appearance.color})`
      }}
      popupRole="dialog"
    >
      <AppearancePopover
        appearance={appearance}
        hidden={hidden}
        onChange={onChange}
        labelColors={labelColors}
      />
    </PopoverButton>
  );
};

const AppearancePopover: React.FC<{
  appearance: LabelAppearance;
  hidden: boolean;
  onChange: (apperance: LabelAppearance, hidden: boolean) => void;
  labelColors: string[];
}> = props => {
  const { onChange, appearance, hidden, labelColors } = props;
  const { color, alpha } = appearance;

  return (
    <div className={styles.appearancePopover}>
      <ColorPalette
        value={color}
        onChange={(color: string) => onChange({ color, alpha }, hidden)}
        colors={labelColors}
      />
      <div className={styles.alphaPane}>
        <Button
          icon={hidden ? 'material-visibility_off' : 'material-visibility'}
          variant="link"
          size="small"
          onClick={() => onChange(appearance, !hidden)}
        />
        <Slider
          className={styles.alphaSlider}
          min={0}
          max={100}
          step={10}
          value={alpha * 100}
          onChange={(v: number) => onChange({ color, alpha: v / 100 }, hidden)}
        />
      </div>
    </div>
  );
};

const ShortcutIconButton: React.FC<
  { shortcut: string; 'aria-label': string } & ButtonProps
> = props => {
  const { shortcut, ...rest } = props;
  useKeyboardShortcut(shortcut, props.onClick ?? (() => {}));
  return (
    <ShortcutTooltip label={rest['aria-label']} shortcut={shortcut}>
      <Button {...rest} />
    </ShortcutTooltip>
  );
};
