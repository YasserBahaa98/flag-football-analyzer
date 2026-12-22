import type { PerspectiveCamera, Quaternion, Vector3 } from 'three';

export type Stand = { pos: Vector3; q: Quaternion; fov: number };
/** Puts the camera part of the way from one stand to another: it moves, turns and zooms together. */
export function glide(cam: PerspectiveCamera, from: Stand, to: Stand, share: number) {
  // Worked out before anything is written, because `to` may be the camera's own position and direction.
  const q = from.q.clone().slerp(to.q, share), pos = from.pos.clone().lerp(to.pos, share), fov = from.fov + (to.fov - from.fov) * share;
  cam.quaternion.copy(q); cam.position.copy(pos); cam.fov = fov;
}
