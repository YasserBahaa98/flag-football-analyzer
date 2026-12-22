// Turns a player's path into body movement for the 3D replay. Only the path is
// measured. Which way a player faces and how the legs move are an illustration.
import { at, type Sample } from './motion';
import type { Pt } from './types';

export type Step = { t: number; heading: number; phase: number; speed: number; forward: number; lean: number };

const ramp = (v: number, a: number, b: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const DT = 0.05, SPIN = 7; // the fastest anyone turns round, in radians per second: half a turn takes about 0.45 seconds
/** Yards covered by one full cycle of both legs. */
export const cycleLength = (speed: number) => 1.25 + 0.34 * Math.min(speed, 9);

/**
 * `watch` says what the player looks at when not running flat out, and `turn`
 * is the speed range over which they turn to face where they are going.
 * Everything is worked out up front, so scrubbing backwards looks right too.
 */
export function gait(path: Sample[], watch: (t: number, s: Sample) => Pt | null, turn: (t: number) => [number, number]): Step[] {
  if (!path.length) return [];
  const t0 = path[0].t, n = Math.max(1, Math.round((path[path.length - 1].t - t0) / DT)), raw: { t: number; s: Sample; x: number; y: number }[] = [];
  let last: Pt = { x: 1, y: 0 };
  for (let i = 0; i <= n; i++) {
    const t = t0 + i * DT, s = at(path, t, 9)!, w = watch(t, s), run = ramp(s.speed, ...turn(t));
    let x = 0, y = 0;
    if (s.speed > 0.05) { x += (s.vx / s.speed) * run; y += (s.vy / s.speed) * run; }
    if (w) { const d = Math.hypot(w.x - s.x, w.y - s.y); if (d > 0.4) { x += ((w.x - s.x) / d) * (1 - run); y += ((w.y - s.y) / d) * (1 - run); } }
    if (Math.hypot(x, y) < 0.15) { x = last.x; y = last.y; }
    const l = Math.hypot(x, y); last = { x: x / l, y: y / l };
    raw.push({ t, s, ...last });
  }
  const out: Step[] = [];
  let phase = 0, prev = 0;
  const want = raw.map((_, i) => {
    let x = 0, y = 0;
    for (let j = -5; j <= 5; j++) { const q = raw[Math.max(0, Math.min(raw.length - 1, i + j))], w = 6 - Math.abs(j); x += q.x * w; y += q.y * w; }
    let heading = Math.atan2(y, x);
    while (i && heading - prev > Math.PI) heading -= 2 * Math.PI;
    while (i && heading - prev < -Math.PI) heading += 2 * Math.PI;
    return (prev = heading);
  });
  // Opposite directions cancel out in that average, and people would flip round in a blink. Turning starts a little earlier and ends a little later instead.
  const on = [...want], back = [...want], most = SPIN * DT, near = (a: number, b: number) => a + Math.max(-most, Math.min(most, b - a));
  for (let i = 1; i < on.length; i++) on[i] = near(on[i - 1], want[i]);
  for (let i = back.length - 2; i >= 0; i--) back[i] = near(back[i + 1], want[i]);
  raw.forEach((r, i) => {
    const heading = (on[i] + back[i]) / 2;
    const forward = r.s.speed > 0.3 ? (r.s.vx * Math.cos(heading) + r.s.vy * Math.sin(heading)) / r.s.speed : 1;
    if (i) phase += ((forward < -0.35 ? -1 : 1) * r.s.speed * DT * 2 * Math.PI) / cycleLength(r.s.speed);
    const a = raw[Math.max(0, i - 2)].s, b = raw[Math.min(raw.length - 1, i + 2)].s, side = (r.s.vx * (b.vy - a.vy) - r.s.vy * (b.vx - a.vx)) / (4 * DT) / Math.max(2, r.s.speed);
    out.push({ t: r.t, heading, phase, speed: r.s.speed, forward, lean: Math.max(-0.32, Math.min(0.32, side / 26)) });
  });
  return out;
}

export function stepAt(g: Step[], t: number): Step | null {
  if (!g.length) return null;
  const f = Math.max(0, Math.min(g.length - 1, (t - g[0].t) / DT)), i = Math.min(g.length - 1, Math.floor(f)), a = g[i], b = g[Math.min(g.length - 1, i + 1)], k = f - i;
  const mix = (u: number, v: number) => u + (v - u) * k;
  return { t, heading: mix(a.heading, b.heading), phase: mix(a.phase, b.phase), speed: mix(a.speed, b.speed), forward: mix(a.forward, b.forward), lean: mix(a.lean, b.lean) };
}
