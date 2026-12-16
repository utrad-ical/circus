import { Vector2, Vector3 } from 'three';
import type { Ellipse, Ellipsoid } from '../../../common/geometry/Ellipsoid.ts';
import {
  type Section,
  vectorizeSection
} from '../../../common/geometry/Section.ts';

export default function intersectEllipsoidAndSection(
  ellipsoid: Ellipsoid,
  section: Section,
  resolution: Vector2
): (Ellipse & { rotate: number }) | undefined {
  const { radiusX, radiusY, radiusZ } = ellipsoid;
  if (
    radiusX <= 0 ||
    radiusY <= 0 ||
    radiusZ <= 0 ||
    resolution.x <= 0 ||
    resolution.y <= 0
  )
    return;

  // Scale the ellipsoid to a unit sphere. Screen pixel (x, y) maps to
  // p + x*u + y*v, so the outline satisfies |p + x*u + y*v|² = 1.
  const radii = new Vector3(radiusX, radiusY, radiusZ);
  const { origin, xAxis, yAxis } = vectorizeSection(section);
  const p = origin.sub(ellipsoid.origin).divide(radii);
  const u = xAxis.divideScalar(resolution.x).divide(radii);
  const v = yAxis.divideScalar(resolution.y).divide(radii);
  const normal = new Vector3().crossVectors(u, v);
  const det = normal.lengthSq();
  if (!(det > 0)) return;

  // The circle center is the point on the plane closest to the sphere center.
  const radiusSquared = 1 - p.dot(normal) ** 2 / det;
  if (!(radiusSquared > 0)) return;
  const center = new Vector2(
    new Vector3().crossVectors(v, p).dot(normal) / det,
    new Vector3().crossVectors(p, u).dot(normal) / det
  );

  // Diagonalize the centered quadratic form a*x² + 2*b*x*y + c*y².
  // Use the determinant for the smaller eigenvalue to avoid cancellation.
  const a = u.lengthSq();
  const b = u.dot(v);
  const c = v.lengthSq();
  const gap = Math.hypot(a - c, 2 * b);
  const large = (a + c + gap) / 2;
  const small = det / large;
  return {
    origin: center,
    radiusX: Math.sqrt(radiusSquared / small),
    radiusY: Math.sqrt(radiusSquared / large),
    rotate: gap === 0 ? 0 : Math.atan2(-2 * b, c - a) / 2
  };
}
