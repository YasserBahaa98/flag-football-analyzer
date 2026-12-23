// When the flag came off, and who pulled it. The flag itself is too small to see. But a pull looks like nothing else on the
// ground: a defender gets within reach of the runner, and then the runner slows down and so does everybody. After a miss the
// runner just goes on, and somebody else gets there later.
import { at, type Sample } from '../core/motion';

export type Runner = { line: Sample[]; offence: boolean };
export type Pull = { t: number; by: number };
/** Within reach, in yards. Places far from the camera are good to about a yard. */
const REACH = 2.1;
/** A puller often stays beside the runner. The pull was when they got there, at most this long before they were closest. */
const BACK = 0.5;
/** Whoever slows down this much, in yards a second, was running. */
const RUN = 1.8;

/** `on` had the ball from `from` on, and `end` is about when the running was over. */
export function readPull(people: Runner[], on: number, from: number, end: number): Pull | null {
  const run = people[on].line, last = run[run.length - 1]?.t ?? 0, speed = (l: Sample[], t: number) => at(l, t, 0.2)?.speed, avg = (v: (number | undefined)[]) => { const l = v.filter((q): q is number => q !== undefined); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : undefined; };
  const over = (f: (t: number) => number | undefined, a: number, b: number) => { const v: (number | undefined)[] = []; for (let t = a; t <= b + 1e-6; t += 0.1) v.push(f(t)); return avg(v); };
  const all = (t: number) => { const v = people.map((p) => speed(p.line, t)).filter((q): q is number => q !== undefined).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : undefined; };
  type Try = { t: number; near: number; by: number; gap: number; score: number };
  const tries: Try[] = [], part = (was: number, now: number, least: number) => Math.max(-1, Math.min(1, (was - now) / Math.max(was, least)));
  people.forEach((p, by) => {
    if (p.offence === people[on].offence) return; const l: { t: number; gap: number }[] = [];
    for (let t = from + 0.1; t <= Math.min(last, end + 4); t += 0.05) { const a = at(run, t, 0.2), b = at(p.line, t, 0.2); if (a && b) l.push({ t, gap: Math.hypot(a.x - b.x, a.y - b.y) }); }
    l.forEach(({ t, gap }, n) => {
      if (gap > REACH || l.slice(Math.max(0, n - 8), n + 9).some((q) => q.gap < gap)) return;
      const was = over((x) => speed(run, x), t - 0.6, t) ?? 0; if ((was < RUN && gap > 0.8) || (t > end + 0.5 && was < 4)) return;
      const now = over((x) => (x <= last ? speed(run, x) : undefined), t + 0.9, t + 1.65) ?? was * 0.6, before = over(all, t - 0.8, t) ?? 0, after = over(all, t + 0.8, t + 1.8) ?? before;
      // The hand is on the flag a moment before the two are closest.
      let k = n; while (k > 0 && t - l[k - 1].t < BACK && l[k - 1].gap < gap + 0.3) k--;
      tries.push({ t: l[k].t, near: t, by, gap, score: -Math.max(0, gap - 0.5) + 1.5 * part(was, now, 2.5) + 0.6 * part(before, after, 2) - 0.15 * Math.max(0, t - end - 0.7) });
    });
  });
  if (!tries.length) return null;
  // Whoever got there later says that this one missed.
  const final = tries.map((q) => ({ ...q, score: q.score - tries.reduce((s, r) => s + (r.near > q.near + 0.3 ? 0.7 * Math.min(1, Math.max(0, 1.7 - r.gap)) : 0), 0) })).sort((a, b) => b.score - a.score), best = final[0];
  return best.score < -0.2 ? null : { t: best.t, by: best.by };
}
