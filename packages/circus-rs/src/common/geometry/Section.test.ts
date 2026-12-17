import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as su from '../../browser/section-util.ts';
import * as sect from './Section.ts';
import type { Vector2D } from './Vector.ts';
import { Vector3, Vector2 } from 'three';

test('parallelToX', () => {
  assert.equal(su.parallelToX(new Vector3(1, 0, 0)), true);
  assert.equal(su.parallelToX(new Vector3(-1, 0, 0)), true);
  assert.equal(su.parallelToX(new Vector3(0, 1, 0)), false);
  assert.equal(su.parallelToX(new Vector3(0, -1, 0)), false);
  assert.equal(su.parallelToX(new Vector3(0, 0, 1)), false);
  assert.equal(su.parallelToX(new Vector3(0, 0, -1)), false);
  assert.equal(su.parallelToX(new Vector3(0.5, 0.5, 0.5)), false);
});

test('parallelToY', () => {
  assert.equal(su.parallelToY(new Vector3(1, 0, 0)), false);
  assert.equal(su.parallelToY(new Vector3(-1, 0, 0)), false);
  assert.equal(su.parallelToY(new Vector3(0, 1, 0)), true);
  assert.equal(su.parallelToY(new Vector3(0, -1, 0)), true);
  assert.equal(su.parallelToY(new Vector3(0, 0, 1)), false);
  assert.equal(su.parallelToY(new Vector3(0, 0, -1)), false);
  assert.equal(su.parallelToY(new Vector3(0.5, 0.5, 0.5)), false);
});

test('parallelToZ', () => {
  assert.equal(su.parallelToZ(new Vector3(1, 0, 0)), false);
  assert.equal(su.parallelToZ(new Vector3(-1, 0, 0)), false);
  assert.equal(su.parallelToZ(new Vector3(0, 1, 0)), false);
  assert.equal(su.parallelToZ(new Vector3(0, -1, 0)), false);
  assert.equal(su.parallelToZ(new Vector3(0, 0, 1)), true);
  assert.equal(su.parallelToZ(new Vector3(0, 0, -1)), true);
  assert.equal(su.parallelToZ(new Vector3(0.5, 0.5, 0.5)), false);
});

test('detectOrthogonalSection', () => {
  assert.equal(
    su.detectOrthogonalSection({
      origin: [0, 0, 0],
      xAxis: [1, 0, 0],
      yAxis: [0, 1, 0]
    }),
    'axial'
  );
  assert.equal(
    su.detectOrthogonalSection({
      origin: [0, 0, 0],
      xAxis: [0, 1, 0],
      yAxis: [0, 0, 1]
    }),
    'sagittal'
  );
  assert.equal(
    su.detectOrthogonalSection({
      origin: [0, 0, 0],
      xAxis: [1, 0, 0],
      yAxis: [0, 0, 1]
    }),
    'coronal'
  );
  assert.equal(
    su.detectOrthogonalSection({
      origin: [0, 0, 0],
      xAxis: [1, 2, 0],
      yAxis: [0, 1, 0]
    }),
    'oblique'
  );
});

test('transform', () => {
  const section = {
    origin: [1, 3, 5],
    xAxis: [2, 5, 9],
    yAxis: [8, 8, 10]
  };
  const t = sect.translateSection(section, new Vector3(10, 11, 12));
  assert.deepEqual(t.origin, [11, 14, 17]);
});

describe('intersectionOfTwoSections', () => {
  const axial = {
    origin: [0, 0, 50],
    xAxis: [100, 0, 0],
    yAxis: [0, 100, 0]
  };

  test('keeps the entire diagonal when two edges report the same corner', () => {
    const oblique = {
      origin: [-40, -60, 0],
      xAxis: [200, 200, 0],
      yAxis: [-20, 20, 100]
    };
    const line = sect.intersectionOfTwoSections(axial, oblique);
    assert.ok(line);
    assert.ok(Math.abs(line.distance() - Math.hypot(100, 100)) < 1e-9);
  });

  test('keeps both endpoints on shared edges during small diagonal rotations', () => {
    const section = su.createOrthogonalMprSection(
      [512, 512],
      [350, 350, 415],
      'axial',
      207.5
    );
    const center = sect.sectionCenter(section);
    for (const pixels of [7, 8, 9]) {
      const angle = -pixels * 0.3;
      const tilted = su.rotateAroundXAxis(
        su.rotateAroundYAxis(section, angle),
        angle
      );
      const line = sect.intersectionOfTwoSections(section, tilted);
      assert.ok(line, `Missing line at ${pixels} px`);
      assert.ok(line.getCenter(new Vector3()).distanceTo(center) < 1e-9);
      assert.ok(Math.abs(line.end.x - line.start.x) > 350 - 1e-9);
    }
  });

  test('excludes an intersection just beyond the edge of a section', () => {
    const outside = {
      origin: [0, 100 + 1e-6, 0],
      xAxis: [100, 0, 0],
      yAxis: [0, 0, 100]
    };
    assert.equal(sect.intersectionOfTwoSections(axial, outside), null);
  });

  test('a single corner or coincident planes do not define a line', () => {
    const touching = {
      origin: [-50, 50, 0],
      xAxis: [100, -100, 0],
      yAxis: [0, 0, 100]
    };
    assert.equal(sect.intersectionOfTwoSections(axial, touching), null);
    assert.equal(sect.intersectionOfTwoSections(axial, axial), null);
  });

  test('rotating and scaling an oblique section in its own plane produces no line', () => {
    const section = {
      origin: [0, 0, 0],
      xAxis: [30, 40, 0],
      yAxis: [-32, 24, 30]
    };
    const rotated = {
      origin: section.origin,
      xAxis: section.xAxis.map((x, i) => (x + section.yAxis[i]) / 10),
      yAxis: section.yAxis.map((y, i) => (y - section.xAxis[i]) / 10)
    };
    assert.equal(sect.intersectionOfTwoSections(section, rotated), null);
  });
});

describe('adjustOnResized', () => {
  test('axial', () => {
    const oldSection = {
      origin: [0, 0, 0],
      xAxis: [6, 0, 0],
      yAxis: [0, 6, 0]
    };
    const beforeResolution: Vector2D = [6, 6];
    const afterResolution: Vector2D = [12, 12];

    const newSection = su.adjustOnResized(
      oldSection,
      beforeResolution,
      afterResolution
    );
    assert.deepEqual(newSection, {
      origin: [-3, -3, 0],
      xAxis: [12, 0, 0],
      yAxis: [0, 12, 0]
    });
  });

  test('smaller', () => {
    const oldSection = {
      origin: [3, 4, 0],
      xAxis: [0, 16, 12], // length: 20
      yAxis: [0, -12, 16] // length: 20
      // center is [6, 14]
      // origin to center is [0, 2, 14]
    };
    const beforeResolution: Vector2D = [20, 20];
    const afterResolution: Vector2D = [10, 10];

    const newSection = su.adjustOnResized(
      oldSection,
      beforeResolution,
      afterResolution
    );
    assert.deepEqual(newSection, {
      origin: [3, 5, 7], // origin + (origin to center) / 2
      xAxis: [0, 8, 6], // half of before
      yAxis: [0, -6, 8] // half of before
    });
  });
});

test('distanceFromPointToSection', () => {
  const a = {
    origin: [0, 0, 0],
    xAxis: [2, 0, 0],
    yAxis: [0, 2, 0]
  };
  const p = new Vector3(2, 3, -5);
  const d = sect.distanceFromPointToSection(a, p);
  assert.equal(d, 5);
});

test('dotFromPointToSection', () => {
  const a = {
    origin: [0, 0, 0],
    xAxis: [2, 0, 0],
    yAxis: [0, 2, 0]
  };
  const p = new Vector3(2, 3, -5);
  const d = sect.dotFromPointToSection(a, p);
  assert.equal(d, -5);
});

test('sectionEquals', () => {
  const a = {
    origin: [0, 0, 1],
    xAxis: [1, 1, 1],
    yAxis: [2, 2, 2]
  };
  assert.equal(sect.sectionEquals(a, a), true);
  assert.equal(sect.sectionEquals(a, { ...a, origin: [0, 1, 1] }), false);
});

test('sectionOverlapsVolume', () => {
  const t = (mmSection: sect.Section, expected: boolean) => {
    const resolution = new Vector2(10, 10);
    const voxelSize = new Vector3(1, 1, 1);
    const voxelCount = new Vector3(10, 10, 10);
    const vSection = sect.vectorizeSection(mmSection);
    assert.equal(vSection.xAxis.dot(vSection.yAxis), 0);
    const actual = su.sectionOverlapsVolume(
      mmSection,
      resolution,
      voxelSize,
      voxelCount
    );
    assert.equal(actual, expected);
  };
  t(
    {
      origin: [10.1, 10.1, 0],
      xAxis: [10, 0, 0],
      yAxis: [0, 10, 0]
    },
    false
  );
  t(
    {
      origin: [10, 10, 0],
      xAxis: [10, 0, 0],
      yAxis: [0, 10, 0]
    },
    true
  );
  t(
    {
      origin: [0, 0, 0],
      xAxis: [10, 0, 0],
      yAxis: [0, 10, 0]
    },
    true
  );
  t(
    {
      origin: [1, 1, 1],
      xAxis: [1, 0, 0],
      yAxis: [0, 1, 0]
    },
    true
  );
  t(
    {
      origin: [-1, -1, 1],
      xAxis: [1000, 0, 0],
      yAxis: [0, 1000, 0]
    },
    true
  );
});

test('sectionCenter', () => {
  const section = {
    origin: [3, 4, 0],
    xAxis: [0, 16, 12], // length: 20
    yAxis: [0, -12, 16] // length: 20
    // center is [6, 14]
    // origin to center is [0, 2, 14]
  };
  const center = sect.sectionCenter(section);
  assert.deepEqual(center, new Vector3(3, 6, 14));
});

describe('getSectionFromPoints', () => {
  const x = [200, 0, 0];
  const y = [0, 200, 0];

  test('rejects collinear points even when subtraction leaves roundoff', () => {
    assert.throws(
      () =>
        su.getSectionFromPoints(
          [
            [10.1, 10, 30],
            [20.1, 20, 60],
            [30.1, 30, 90]
          ],
          x,
          y
        ),
      /same line/
    );
  });

  test('a small triangle still defines a plane', () => {
    const section = su.getSectionFromPoints(
      [
        [0, 0, 1],
        [0.001, 0, 1],
        [0, 0.001, 1]
      ],
      x,
      y
    );
    assert.equal(section.origin[2], 1);
    assert.equal(Math.abs(sect.normalVector(section).z), 1);
  });
});
