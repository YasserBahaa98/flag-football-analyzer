import type { Pt } from '../core/types';

/** A simple pinhole camera beside the field, used only for the demo and tests. */
export type Cam = { x: number; y: number; z: number; aimX: number; aimY: number; fov: number };
export const ASPECT = 16 / 9;

export function project(c: Cam, X: number, Y: number, Z = 0): (Pt & { scale: number }) | null {
  let fx = c.aimX - c.x, fy = c.aimY - c.y, fz = -c.z;
  const n = Math.hypot(fx, fy, fz); fx /= n; fy /= n; fz /= n;
  const rl = Math.hypot(fx, fy), rx = fy / rl, ry = -fx / rl; // camera right
  const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx; // camera up = right x forward
  const dx = X - c.x, dy = Y - c.y, dz = Z - c.z;
  const depth = dx * fx + dy * fy + dz * fz;
  if (depth < 0.5) return null;
  const f = 0.5 / Math.tan((c.fov * Math.PI) / 360);
  return { x: 0.5 + (f * (dx * rx + dy * ry)) / depth, y: 0.5 - (f * ASPECT * (dx * ux + dy * uy + dz * uz)) / depth, scale: (f * ASPECT) / depth };
}
