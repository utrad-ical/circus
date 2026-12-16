import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2, Vector3 } from 'three';
import { convertScreenCoordinateToVolumeCoordinate } from '../../section-util.ts';
import intersect from './intersectEllipsoidAndSection.ts';

const sphere = {
  origin: new Vector3(218, 256, 256.5),
  radiusX: 48,
  radiusY: 48,
  radiusZ: 48
};
const axial = {
  origin: [0, 0, 256.5],
  xAxis: [512, 0, 0],
  yAxis: [0, 512, 0]
};
const resolution = new Vector2(512, 512);

test('a central sphere section remains circular when panned', () => {
  for (const x of [0, 1, 218]) {
    const ellipse = intersect(
      sphere,
      { ...axial, origin: [x, 0, 256.5] },
      resolution
    );
    assert.ok(ellipse);
    assert.ok(ellipse.origin.distanceTo(new Vector2(218 - x, 256)) < 1e-10);
    assert.equal(ellipse.radiusX, 48);
    assert.equal(ellipse.radiusY, 48);
    assert.equal(ellipse.rotate, 0);
  }
});

test('the oblique outline maps onto the ellipsoid with unequal screen scales', () => {
  const shape = { ...sphere, radiusY: 32, radiusZ: 24 };
  const section = {
    origin: [108, -14, 66.5],
    xAxis: [400, 300, 0],
    yAxis: [-180, 240, 400]
  };
  const size = new Vector2(800, 400);
  const ellipse = intersect(shape, section, size);
  assert.ok(ellipse);
  const { origin, radiusX, radiusY, rotate } = ellipse;
  assert.ok(radiusX > 0 && radiusY > 0);
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 6;
    const point = new Vector2(radiusX * Math.cos(t), radiusY * Math.sin(t))
      .add(origin)
      .rotateAround(origin, rotate);
    const p = convertScreenCoordinateToVolumeCoordinate(
      section,
      size,
      point
    ).sub(shape.origin);
    const distance = Math.hypot(
      p.x / shape.radiusX,
      p.y / shape.radiusY,
      p.z / shape.radiusZ
    );
    assert.ok(Math.abs(distance - 1) < 1e-10);
  }
});

test('a tangent, disjoint or degenerate section has no outline', () => {
  for (const z of [304.5, 305.5]) {
    assert.equal(
      intersect(sphere, { ...axial, origin: [0, 0, z] }, resolution),
      undefined
    );
  }
  assert.equal(
    intersect({ ...sphere, radiusZ: 0 }, axial, resolution),
    undefined
  );
  assert.equal(
    intersect(sphere, { ...axial, yAxis: axial.xAxis }, resolution),
    undefined
  );
});
