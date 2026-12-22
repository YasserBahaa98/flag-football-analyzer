// Finds the ground from people: someone twice as far away looks half as tall, so feet and heads
// together give the camera's height and tilt, in yards, without any markings on the field.
import type { Pt } from '../core/types';
import { flip, mul, pixel, ray, solveN, tilt, turn, type M3, type Pose } from './view';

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
  const res = ([pitch, roll, lh]: number[], q: (typeof use)[0]) => {
    const pose = { ...q.pose, r: mul(tilt(pitch, roll), q.pose.r) }, H = Math.exp(lh), { b } = q, foot = { x: b.x + b.w / 2, y: b.y + b.h }, g = toGround(foot, pose, H, aspect);
    if (!g || Math.hypot(g.x, g.y) > 120) return -1.5; const head = toPicture(g, TALL, pose, H, aspect); return head ? Math.log(b.h / Math.max(1e-4, foot.y - head.y)) : -1.5;
  };
  // Bending and hidden legs make people look shorter, never taller, so "too short" counts for less.
  const S = 0.11, weight = (e: number) => 1 / (1 + (e / (e < 0 ? S * 1.1 : S)) ** 2) ** 2, cost = (p: number[]) => { let c = 0; for (const q of use) { const e = res(p, q) / S; c += 1 - 1 / (1 + e * e); } return c / use.length + 0.02 * ((p[2] - Math.log(2.4)) / 0.6) ** 2 + 0.01 * (p[1] / 0.05) ** 2; };
  let best: number[] = [], bc = Infinity; const tries: number[] = []; if (hold) tries.push(hold.pitch); else for (let q = -0.75; q <= 0.26; q += 0.03) tries.push(q);
  for (const pitch of tries) for (const H of [1.4, 1.8, 2.4, 3.4, 5, 8, 12, 18]) { const p = [pitch, hold?.roll ?? 0, Math.log(H)], c = cost(p); if (c < bc) { bc = c; best = p; } }
  let p = best, lam = 1e-2;
  for (let it = 0; it < 40; it++) {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0], eps = [1e-4, 1e-4, 1e-3];
    for (const q of use) { const e = res(p, q); if (e <= -1.5) continue; const w = weight(e), J = eps.map((d, i) => { const s = [...p]; s[i] += d; return (res(s, q) - e) / d; }); for (let a = 0; a < 3; a++) { g[a] -= w * J[a] * e; for (let c = 0; c < 3; c++) A[a][c] += w * J[a] * J[c]; } }
    if (hold) for (const a of [0, 1]) { A[a] = [0, 0, 0]; A[a][a] = 1; A[2][a] = 0; g[a] = 0; }
    else A[1][1] += use.length * 0.02 * S * S / 0.0025; if (!hold) g[1] -= (use.length * 0.02 * S * S / 0.0025) * p[1]; for (let a = 0; a < 3; a++) A[a][a] *= 1 + lam;
    const s = solveN(A, g); if (!s) break; const n = p.map((v, i) => v + s[i]), c = cost(n);
    if (c < bc) { const gain = bc - c; bc = c; p = n; lam = Math.max(1e-4, lam / 3); if (gain < 1e-8) break; } else { lam *= 4; if (lam > 1e4) break; }
  }
  const errs = use.map((q) => res(p, q)), good = errs.filter((e) => Math.abs(e) < 0.25).map(Math.abs).sort((a, b) => a - b);
  return { r: tilt(p[0], p[1]), pitch: p[0], roll: p[1], height: Math.exp(p[2]), error: good[good.length >> 1] ?? 1, used: good.length / use.length, cost: bc };
}
