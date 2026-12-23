import NumberInput from '#components/NumberInput.tsx';
import type { Editor } from './processor-types.ts';
import type { Structure } from '@utrad-ical/circus-rs';
import classnames from 'classnames';
import React, { type FC, type MouseEventHandler, useState } from 'react';
import styles from './ed-options.module.css';

const Square: FC<{
  isCenter: boolean;
  value: number;
  onClick: MouseEventHandler<HTMLButtonElement>;
}> = props => {
  const { isCenter, value, onClick } = props;
  return (
    <button
      className={classnames(styles.square, {
        [styles.center]: isCenter,
        [styles.active]: value === 1
      })}
      disabled={isCenter}
      onClick={onClick}
    >
      {value}
    </button>
  );
};

const Board: FC<{
  structure: Structure;
  sliceNumber: number;
  onChange: (array: Uint8Array) => void;
}> = props => {
  const { structure, sliceNumber, onChange } = props;
  const { width, height, nSlices, array } = structure;
  const position = (x: number, y: number, z: number) =>
    x + width * (y + height * z);
  const center = position(
    Math.floor(width / 2),
    Math.floor(height / 2),
    Math.floor(nSlices / 2)
  );
  const toggle = (index: number) => {
    const next = array.slice();
    next[index] = 1 - next[index];
    onChange(next);
  };
  return (
    <div className="board">
      {Array.from({ length: height }, (_, y) => (
        <div key={y} className="board-row">
          {Array.from({ length: width }, (_, x) => {
            const index = position(x, y, sliceNumber);
            return (
              <Square
                key={x}
                value={array[index]}
                onClick={() => toggle(index)}
                isCenter={index === center}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};

const newStructure = (width: number, height: number, nSlices: number) => {
  const structure = new Uint8Array(width * height * nSlices);
  const center = [
    Math.floor(width / 2),
    Math.floor(height / 2),
    Math.floor(nSlices / 2)
  ];
  for (let k = 0; k < nSlices; k++) {
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const distance =
          ((i - center[0]) ** 2 +
            (j - center[1]) ** 2 +
            (k - center[2]) ** 2) **
          0.5;
        if (distance <= Math.max(...center)) {
          const pos = i + j * width + k * width * height;
          structure[pos] = 1;
        }
      }
    }
  }
  return structure;
};

const dimensions = ['width', 'height', 'nSlices'] as const;
const captions = { width: 'Width', height: 'Height', nSlices: 'nSlices' };

export const OptionsEditor: Editor<Structure> = props => {
  const { value, onChange } = props;
  const [sliceNumber, setSliceNumber] = useState(Math.floor(value.nSlices / 2));

  const resize = (
    field: (typeof dimensions)[number],
    size: number | undefined
  ) => {
    if (
      size === undefined ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > 11 ||
      size === value[field]
    )
      return;
    const next = { ...value, [field]: size };
    if (field === 'nSlices') setSliceNumber(Math.floor(size / 2));
    onChange({
      ...next,
      array: newStructure(next.width, next.height, next.nSlices)
    });
  };

  return (
    <div className={styles.options}>
      <div className={styles.structureShape}>
        {dimensions.map(field => (
          <label key={field}>
            {captions[field]}:&ensp;
            <NumberInput
              value={value[field]}
              name={field}
              min={1}
              max={11}
              onChange={size => resize(field, size)}
            />
          </label>
        ))}
      </div>
      <div>
        <div className={styles.structureTitle}>
          Structuring element &emsp;(
          <label>
            Slice number =&nbsp;
            <NumberInput
              className={styles.sliceNumber}
              min={0}
              max={value.nSlices - 1}
              value={sliceNumber}
              name="sliceNumber"
              onChange={n => {
                if (
                  n !== undefined &&
                  Number.isInteger(n) &&
                  n >= 0 &&
                  n < value.nSlices
                )
                  setSliceNumber(n);
              }}
            />
          </label>
          )
        </div>
        <Board
          structure={value}
          sliceNumber={sliceNumber}
          onChange={array => onChange({ ...value, array })}
        />

        <div className={styles.structureCaption}>
          <Square value={1} onClick={() => {}} isCenter={true} />
          &nbsp;: origin
        </div>
        <br />
      </div>
    </div>
  );
};

export const initialOptions: Structure = {
  array: newStructure(3, 3, 3),
  width: 3,
  height: 3,
  nSlices: 3
};
