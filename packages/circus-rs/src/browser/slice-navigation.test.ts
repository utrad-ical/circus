import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { handlePageByReferenceLine } from './annotation/helper/referenceLine.ts';
import {
  createScrollbar,
  determineThumbStepFromPosition
} from './annotation/helper/scrollbar.ts';
import MprImageSource from './image-source/MprImageSource.ts';
import TwoDimensionalImageSource from './image-source/TwoDimensionalImageSource.ts';
import {
  createOrthogonalMprSection,
  rotateAroundXAxis
} from './section-util.ts';
import pageBy, { pageFrom } from './tool/state/handlePageBy.ts';
import { convertViewerPointToVolumeIndex } from './tool/tool-util.ts';
import type Viewer from './viewer/Viewer.ts';
import type ViewState from './ViewState.ts';
import type { MprViewState, TwoDimensionalViewState } from './ViewState.ts';

function setup(count: number, spacing: number, mode: 'mpr' | '2d' = 'mpr') {
  const source = Object.create(
    mode === 'mpr'
      ? MprImageSource.prototype
      : TwoDimensionalImageSource.prototype
  );
  source.metadata = {
    voxelCount: [500, 500, count],
    voxelSize: [1, 1, spacing]
  };
  let state: ViewState;
  const viewer = {
    getResolution: () => [500, 500],
    getComposition: () => ({ imageSource: source }),
    getState: () => state,
    getLatestState: () => state,
    setState: (next: ViewState) => {
      state = next;
    }
  } as unknown as Viewer;
  state = source.initialState(viewer);
  const bar = () =>
    createScrollbar(viewer, state, {
      position: 'right',
      size: 20,
      marginVertical: 15,
      marginHorizontal: 15,
      visibility: 'always',
      visibilityThreshold: 30,
      drawVisibilityThreshold: false,
      color: 'white',
      lineWidth: 1
    });
  return {
    viewer,
    bar,
    mpr: () => state as MprViewState,
    image: () => (state as TwoDimensionalViewState).imageNumber
  };
}

test('axial paging keeps rendering and brush coordinates on the same slice', () => {
  for (const count of [1, 100, 101]) {
    for (const spacing of [0.5, 0.8, 1, 1.25, 5]) {
      const { viewer, mpr } = setup(count, spacing);
      const check = (index: number) => {
        const z = mpr().section.origin[2];
        assert.equal(z, (index + 0.5) * spacing);
        assert.equal(Math.fround(z / spacing), index + 0.5);
        assert.equal(convertViewerPointToVolumeIndex(viewer, 25, 25).z, index);
      };
      check(Math.floor(count / 2));
      pageBy(viewer, -count);
      for (let i = 0; i < count; i++) {
        check(i);
        pageBy(viewer, 1);
      }
      check(count - 1);
      pageBy(viewer, -1);
      check(Math.max(0, count - 2));
    }
  }
});

test('reference line and scrollbar drags snap the target axis and can return to the starting slice', () => {
  const { viewer, mpr, bar } = setup(100, 0.8);
  for (const [axis, orientation] of (
    ['sagittal', 'coronal', 'axial'] as const
  ).entries()) {
    const spacing = axis === 2 ? 0.8 : 1;
    const section = createOrthogonalMprSection(
      [500, 500],
      [500, 500, 80],
      orientation,
      3.5 * spacing
    );
    const base = { ...mpr(), section };
    viewer.setState(base);
    const scroll = bar();
    assert.equal(scroll.thumbStep, 3);
    const delta = new Vector3().setComponent(axis, spacing * 0.6);
    handlePageByReferenceLine(viewer, delta, base);
    assert.equal(mpr().section.origin[axis], 4.5 * spacing);
    handlePageByReferenceLine(viewer, delta.multiplyScalar(-100), base);
    assert.equal(mpr().section.origin[axis], 0.5 * spacing);
    pageFrom(viewer, base, 1.7);
    assert.equal(mpr().section.origin[axis], 5.5 * spacing);
    pageFrom(viewer, base, 0);
    assert.deepEqual(mpr(), base);
  }
});

test('2D thumb travel covers only valid image indices, including a single image', () => {
  for (const count of [1, 3]) {
    const { viewer, bar, image } = setup(count, 1, '2d');
    const scroll = bar();
    assert.equal(scroll.scrollbarSteps, count);
    for (const position of [-1, 500]) {
      const step = determineThumbStepFromPosition(scroll, position);
      pageFrom(viewer, scroll.viewState, step);
      assert.equal(image(), position < 0 ? 0 : count - 1);
    }
    pageBy(viewer, 1);
    assert.equal(image(), count - 1);
  }
});

test('oblique scrollbar projects the voxel centers onto the normal and keeps sub-mm motion', () => {
  const { viewer, mpr, bar } = setup(100, 1);
  const section = rotateAroundXAxis(mpr().section, 1);
  viewer.setState({ ...mpr(), section });
  const angle = Math.PI / 180;
  const width = 499 * Math.sin(angle) + 99 * Math.cos(angle);
  const start = bar();
  assert.ok(Math.abs(start.scrollbarSteps - 1 - width) < 1e-9);
  pageFrom(viewer, start.viewState, 0.25);
  assert.ok(Math.abs(bar().thumbStep - start.thumbStep - 0.25) < 1e-9);
  handlePageByReferenceLine(viewer, new Vector3(0, 0, 0.3), mpr());
  assert.ok(
    Math.abs(bar().thumbStep - start.thumbStep - 0.25 - 0.3 * Math.cos(angle)) <
      1e-9
  );
  for (const end of [0, width]) {
    pageFrom(viewer, start.viewState, end - start.thumbStep);
    assert.ok(Math.abs(bar().thumbStep - end) < 1e-9);
  }
});
