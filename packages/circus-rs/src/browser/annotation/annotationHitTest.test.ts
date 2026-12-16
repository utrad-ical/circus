import assert from 'node:assert/strict';
import { test } from 'node:test';
import type ViewerEvent from '../viewer/ViewerEvent.ts';
import type ViewState from '../ViewState.ts';
import type Annotation from './Annotation.ts';
import Cuboid from './Cuboid.ts';
import Ellipsoid from './Ellipsoid.ts';
import PlaneFigure from './PlaneFigure.ts';
import Point from './Point.ts';
import Ruler from './Ruler.ts';

const mpr = (z: number, tilt = 0): ViewState => ({
  type: 'mpr',
  section: { origin: [0, 0, z], xAxis: [100, 0, tilt], yAxis: [0, 100, 0] },
  window: { width: 100, level: 50 }
});

const image = (imageNumber: number): ViewState => ({
  type: '2d',
  origin: [0, 0],
  xAxis: [100, 0],
  yLength: 100,
  imageNumber
});

function checkHit(
  label: Point | PlaneFigure | Cuboid | Ellipsoid,
  visible: ViewState,
  hidden: ViewState
) {
  let state = hidden;
  let hover: Annotation | undefined;
  let stopped = false;
  const event = {
    viewer: {
      getState: () => state,
      getResolution: () => [100, 100],
      getHoveringAnnotation: () => hover,
      setHoveringAnnotation: (a: Annotation | undefined) => (hover = a),
      setCursorStyle() {},
      renderAnnotations() {},
      getComposition: () => undefined
    },
    viewerX: 20,
    viewerY: 20,
    stopPropagation: () => (stopped = true)
  } as unknown as ViewerEvent;

  label.mouseMoveHandler(event);
  assert.equal(stopped, false);
  assert.equal(hover, undefined);

  state = visible;
  label.mouseMoveHandler(event);
  assert.equal(hover, label);

  // Page away without moving the pointer. Hand must receive the whole drag.
  state = hidden;
  stopped = false;
  label.dragStartHandler(event);
  event.viewerX = 30;
  label.dragHandler(event);
  label.dragEndHandler(event);
  assert.equal(stopped, false);
  assert.equal(hover, undefined);

  state = visible;
  event.viewerX = 20;
  label.mouseMoveHandler(event);
  stopped = false;
  label.dragStartHandler(event);
  assert.equal(stopped, true);
  label.dragEndHandler(event);
}

test('points and planar figures are editable on their 2D image and while dimmed in MPR', () => {
  const point = new Point();
  point.location = [20, 20, 10];
  const plane = new PlaneFigure();
  plane.editable = true;
  plane.min = [20, 20];
  plane.max = [60, 60];
  plane.z = 10;
  for (const label of [point, plane]) {
    checkHit(label, image(10), image(11));
    checkHit(label, mpr(12), mpr(14));
  }
  checkHit(plane, mpr(10), mpr(10, 1));
});

test('dragging a dimmed ruler endpoint brings both ends and the saved section to the current plane', () => {
  const ruler = new Ruler();
  ruler.section = {
    origin: [0, 0, 17],
    xAxis: [100, 0, 0],
    yAxis: [0, 100, 0]
  };
  ruler.start = [20, 20, 17];
  ruler.end = [30, 20, 17];
  const event = {
    viewer: {
      getState: () => mpr(20),
      getResolution: () => [100, 100],
      getHoveringAnnotation: () => ruler,
      setHoveringAnnotation() {},
      setCursorStyle() {},
      renderAnnotations() {},
      getComposition: () => undefined
    },
    viewerX: 20,
    viewerY: 20,
    stopPropagation() {}
  } as unknown as ViewerEvent;
  ruler.mouseMoveHandler(event);
  ruler.dragStartHandler(event);
  event.viewerX = 26;
  ruler.dragHandler(event);
  ruler.dragEndHandler(event);
  assert.deepEqual(ruler.start, [26, 20, 20]);
  assert.deepEqual(ruler.end, [30, 20, 20]);
  assert.deepEqual(ruler.section.origin, [0, 0, 20]);
});

test('solid figure handles require an intersecting, editable section', () => {
  for (const label of [new Cuboid(), new Ellipsoid()]) {
    label.editable = true;
    label.min = [20, 20, 5];
    label.max = [60, 60, 15];
    checkHit(label, mpr(10), mpr(16));
    checkHit(label, mpr(10), mpr(10, 1));
  }
});
