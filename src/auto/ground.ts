// Finds the ground from people: someone twice as far away looks half as tall, so feet and heads
// together give the camera's height and tilt, in yards, without any markings on the field.
import type { Pt } from '../core/types';
import { size } from './size';
import { flip, pixel, ray, solveN, tilt, turn, type M3, type Pose } from './view';

export type Person = { x: number; y: number; w: number; h: number; score: number };
/** Typical height of an adult player's box while moving, in yards (about 1.72 m). */
export const TALL = 1.88;
export type Level = { r: M3; height: number; error: number; used: number; pitch: number; roll: number; cost: number };

/** Where a picture point meets the ground, in level space (x right, y away). Null above the horizon. */
export function toGround(p: Pt, pose: Pose, height: number, aspect: number): Pt | null {
  const d = turn(pose.r, ray(p, pose.f, aspect)); return d[1] < -1e-3 ? { x: (-d[0] * height) / d[1], y: (-d[2] * height) / d[1] } : null;
}
export function toPicture(g: Pt, up: number, pose: Pose, height: number, aspect: number): Pt | null {
  return pixel(turn(flip(pose.r), [g.x, up - height, g.y]), pose.f, aspect);
}

const whole = (b: Person) => b.score > 0.4 && b.h > 0.03 && b.y > 0.004 && b.y + b.h < 0.985 && b.x > 0.004 && b.x + b.w < 0.996 && b.h / b.w > 0.9;

/** Poses come in with an unknown overall tilt; this finds it, plus the camera height. */
export function levelFrom(frames: { pose: Pose; people: Person[] }[], aspect: number, hold?: { pitch: number; roll: number }): Level | null {
  const all = frames.flatMap(({ pose, people }) => people.filter(whole).map((b) => ({ pose, b })));
  if (all.length < 25) return null;
  const every = Math.max(1, Math.floor(all.length / 900)), use = all.filter((_, i) => i % every === 0);
  const n = use.length, had = Float64Array.from(use.flatMap(({ pose: { r, f }, b }) => [...r, ((b.x + b.w / 2 - 0.5) * aspect) / f, (0.5 - (b.y + b.h)) / f, f, b.y + b.h, b.h]));
  // For one tilt: the direction of everyone's feet and the four numbers that place their heads. The camera height is not needed for this, so it is worked out once per tilt.
  type Aim = Float64Array; const aims = Array.from({ length: 4 }, () => new Float64Array(n * 9));
  const aim = (into: Aim, pitch: number, roll: number): Aim => {
    const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = tilt(pitch, roll);
    for (let i = 0, o = 0, q = 0; i < n; i++, o += 14, q += 9) {
      const b0 = had[o], b1 = had[o + 1], b2 = had[o + 2], b3 = had[o + 3], b4 = had[o + 4], b5 = had[o + 5], b6 = had[o + 6], b7 = had[o + 7], b8 = had[o + 8], x = had[o + 9], y = had[o + 10];
      const r0 = a0 * b0 + a1 * b3 + a2 * b6, r1 = a0 * b1 + a1 * b4 + a2 * b7, r2 = a0 * b2 + a1 * b5 + a2 * b8, r3 = a3 * b0 + a4 * b3 + a5 * b6, r4 = a3 * b1 + a4 * b4 + a5 * b7, r5 = a3 * b2 + a4 * b5 + a5 * b8, r6 = a6 * b0 + a7 * b3 + a8 * b6, r7 = a6 * b1 + a7 * b4 + a8 * b7, r8 = a6 * b2 + a7 * b5 + a8 * b8;
      into[q] = r0 * x + r1 * y + r2; into[q + 1] = r3 * x + r4 * y + r5; into[q + 2] = r6 * x + r7 * y + r8; into[q + 3] = r1; into[q + 4] = r4; into[q + 5] = r7; into[q + 6] = r2; into[q + 7] = r5; into[q + 8] = r8;
    }
    return into;
  };
  /** How much taller person `i` looks than an adult standing there would. -1.5 when they are not on the ground at all. */
  const res = (v: Aim, H: number, i: number) => {
    const q = i * 9, d1 = v[q + 1]; if (!(d1 < -1e-3)) return -1.5; const x = (-v[q] * H) / d1, y = (-v[q + 2] * H) / d1; if (size(x, y) > 120) return -1.5;
    const up = TALL - H, z = v[q + 6] * x + v[q + 7] * up + v[q + 8] * y; if (!(z > 1e-3)) return -1.5; const o = i * 14, head = 0.5 - ((v[q + 3] * x + v[q + 4] * up + v[q + 5] * y) / z) * had[o + 11];
    return Math.log(had[o + 13] / Math.max(1e-4, had[o + 12] - head));
  };
  // Bending and hidden legs make people look shorter, never taller, so "too short" counts for less.
  const S = 0.11, weight = (e: number) => 1 / (1 + (e / (e < 0 ? S * 1.1 : S)) ** 2) ** 2;
  /** Stops early once it is sure to be above `most`, and then gives Infinity. */
  const cost = (p: number[], v: Aim, most: number) => { const H = Math.exp(p[2]), more = 0.02 * ((p[2] - Math.log(2.4)) / 0.6) ** 2, side = 0.01 * (p[1] / 0.05) ** 2; let c = 0; for (let i = 0; i < n; i++) { const e = res(v, H, i) / S; c += 1 - 1 / (1 + e * e); if ((i & 31) === 31 && c / n + more + side > most) return Infinity; } return c / n + more + side; };
  let best: number[] = [], bc = Infinity; const tries: number[] = []; if (hold) tries.push(hold.pitch); else for (let q = -0.75; q <= 0.26; q += 0.03) tries.push(q);
  for (const pitch of tries) { const v = aim(aims[0], pitch, hold?.roll ?? 0); for (const H of [1.4, 1.8, 2.4, 3.4, 5, 8, 12, 18]) { const p = [pitch, hold?.roll ?? 0, Math.log(H)], c = cost(p, v, bc); if (c < bc) { bc = c; best = p; } } }
  let p = best, lam = 1e-2, [now, next, up, over] = aims, A0: number[][] | null = null, g0 = [0, 0, 0]; aim(now, p[0], p[1]);
  for (let it = 0; it < 40; it++) {
    // After a step that did not help, only the step size changes, so the sums are still good.
    if (!A0) {
      A0 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; g0 = [0, 0, 0]; const eps = [1e-4, 1e-4, 1e-3], H = Math.exp(p[2]), H1 = Math.exp(p[2] + eps[2]), J = [0, 0, 0]; aim(up, p[0] + eps[0], p[1]); aim(over, p[0], p[1] + eps[1]);
      for (let i = 0; i < n; i++) { const e = res(now, H, i); if (e <= -1.5) continue; const w = weight(e); J[0] = (res(up, H, i) - e) / eps[0]; J[1] = (res(over, H, i) - e) / eps[1]; J[2] = (res(now, H1, i) - e) / eps[2]; for (let a = 0; a < 3; a++) { g0[a] -= w * J[a] * e; for (let c = 0; c < 3; c++) A0[a][c] += w * J[a] * J[c]; } }
      if (hold) for (const a of [0, 1]) { A0[a] = [0, 0, 0]; A0[a][a] = 1; A0[2][a] = 0; g0[a] = 0; }
      else { A0[1][1] += n * 0.02 * S * S / 0.0025; g0[1] -= (n * 0.02 * S * S / 0.0025) * p[1]; }
    }
    const A = A0.map((r) => [...r]); for (let a = 0; a < 3; a++) A[a][a] *= 1 + lam;
    const s = solveN(A, g0); if (!s) break; const to = p.map((v, i) => v + s[i]), c = cost(to, aim(next, to[0], to[1]), bc);
    if (c < bc) { const gain = bc - c; bc = c; p = to; [now, next] = [next, now]; A0 = null; lam = Math.max(1e-4, lam / 3); if (gain < 1e-8) break; } else { lam *= 4; if (lam > 1e4) break; }
  }
  const H = Math.exp(p[2]), errs = use.map((_, i) => res(now, H, i)), good = errs.filter((e) => Math.abs(e) < 0.25).map(Math.abs).sort((a, b) => a - b);
  return { r: tilt(p[0], p[1]), pitch: p[0], roll: p[1], height: Math.exp(p[2]), error: good[good.length >> 1] ?? 1, used: good.length / use.length, cost: bc };
}
