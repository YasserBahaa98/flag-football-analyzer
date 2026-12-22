import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { glide } from '../src/ui/glide';
import { playInfo } from '../src/core/analyze';
import { ballAt, spaceAt } from '../src/core/ball';
import { cycleLength, gait, stepAt } from '../src/core/gait';
import type { Sample } from '../src/core/motion';
import { demoProject } from '../src/demo/demo';

const line = (vx: number, vy: number, n = 40): Sample[] => Array.from({ length: n }, (_, i) => ({ t: i / 10, x: 20 + (vx * i) / 10, y: 12 + (vy * i) / 10, vx, vy, speed: Math.hypot(vx, vy) }));
const proj = demoProject(), infos = proj.plays.map((p) => playInfo(proj, p));

describe('3D replay', () => {
  it('turns the camera as it moves from one view to another', () => {
    const stand = (x: number, lx: number, fov: number) => { const c = new PerspectiveCamera(fov); c.position.set(x, 5, 20); c.lookAt(lx, 1, 0); return { pos: c.position.clone(), q: c.quaternion.clone(), fov }; };
    const from = stand(-20, 0, 40), cam = new PerspectiveCamera(60); cam.position.set(20, 9, -20); cam.lookAt(0, 1, 0); const to = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: 60 }, whole = from.q.angleTo(to.q); expect(whole).toBeGreaterThan(1);
    // The goal is the camera itself, as in the app. This once left the direction stuck until the very end.
    for (const e of [0, 0.25, 0.5, 0.75, 1]) { cam.position.copy(to.pos); cam.quaternion.copy(to.q); cam.fov = 60; glide(cam, from, { pos: cam.position, q: cam.quaternion, fov: cam.fov }, e); expect(from.q.angleTo(cam.quaternion)).toBeCloseTo(whole * e, 4); expect(cam.position.distanceTo(from.pos)).toBeCloseTo(to.pos.distanceTo(from.pos) * e, 4); expect(cam.fov).toBeCloseTo(40 + 20 * e, 6); }
  });
  it('moves the legs in step with the distance covered, so feet do not slide', () => {
    const g = gait(line(6, 0), () => null, () => [0.8, 2.2]), a = stepAt(g, 1)!, b = stepAt(g, 2)!;
    expect(((b.phase - a.phase) / (2 * Math.PI)) * cycleLength(6)).toBeCloseTo(6, 1);
    expect(b.heading).toBeCloseTo(0, 3);
    expect(Math.abs(stepAt(gait(line(0, 0), () => null, () => [0.8, 2.2]), 3)!.phase)).toBe(0);
  });
  it('lets a slow defender backpedal while watching the ball, and turn to run when fast', () => {
    const ball = { x: 0, y: 12 }, slow = stepAt(gait(line(2, 0), () => ball, () => [3.2, 5.6]), 1.5)!, fast = stepAt(gait(line(7, 0), () => ball, () => [3.2, 5.6]), 1.5)!;
    expect(Math.abs(slow.heading)).toBeCloseTo(Math.PI, 2); expect(slow.forward).toBeLessThan(-0.9); expect(slow.phase).toBeLessThan(0);
    expect(fast.heading).toBeCloseTo(0, 2); expect(fast.phase).toBeGreaterThan(0);
  });
  it('never makes the ball jump, on any demo play', () => {
    let worst = 0, checked = 0;
    for (const i of infos) {
      let last = ballAt(i, i.play.start, proj.field);
      for (let t = i.play.start; t < i.play.end; t += 0.02) {
        const b = ballAt(i, t, proj.field);
        // Handing the ball over in a run play is the one real change of place.
        if (b && last && !(i.play.result === 'run' && b.by !== last.by)) { worst = Math.max(worst, Math.hypot(b.x - last.x, b.y - last.y)); checked++; }
        last = b;
      }
    }
    console.log(`ball: largest move in 0.02 s is ${worst.toFixed(2)} yd over ${checked} steps`);
    expect(worst).toBeLessThan(1.1);
  });
  it('gives an intercepted ball to a defender', () => {
    const l = infos.filter((i) => i.play.result === 'interception'); expect(l.length).toBeGreaterThan(0);
    for (const i of l) { const b = ballAt(i, i.play.moments.throw! + 1.2, proj.field)!; expect(i.players.find((p) => p.id === b.by)?.side).not.toBe(i.play.offense); }
  });
  it('shows the same yards of space as the numbers beside the replay', () => {
    let n = 0;
    for (const i of infos) for (const o of i.open ?? []) { expect(spaceAt(i, i.play.moments.throw!).find((q) => q.id === o.id)!.yards).toBeCloseTo(o.sep, 6); n++; }
    expect(n).toBeGreaterThan(50);
  });
});
