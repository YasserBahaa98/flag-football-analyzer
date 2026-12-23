// The way a camera travels through a whole play, worked out beforehand, so it glides whatever happens on the field.
import type { PlayInfo } from '../core/analyze';
import { ballAt } from '../core/ball';
import { at, type Sample } from '../core/motion';
import type { Field, Pt } from '../core/types';

const STEP = 0.05;
export type Rail = (t: number) => { /** Middle of the action. */ x: number; y: number; /** The players furthest along the field to either side. */ lo: number; hi: number };

/** Evens out a list of numbers with a bell-shaped weight, `wide` steps across. At the ends only what is there counts. */
export function even(l: number[], wide: number): number[] {
  const r = Math.ceil(wide * 3), w = Array.from({ length: r + 1 }, (_, i) => Math.exp(-0.5 * (i / wide) ** 2));
  return l.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const v = l[Math.max(0, Math.min(l.length - 1, i + k))], q = w[Math.abs(k)]; s += v * q; n += q; } return s / n; });
}
/** `shown` is where everyone is drawn, also while nobody sees them. Going by who is seen would make the camera jump each time someone is lost. */
export function rail(info: PlayInfo, shown: Sample[][], field: Field): Rail {
  const { play } = info, n = Math.max(2, Math.ceil((play.end - play.start) / STEP) + 1), raw = { x: [] as number[], y: [] as number[], lo: [] as number[], hi: [] as number[] }, off = info.players.map((p) => p.side === play.offense);
  let last: Pt = { x: info.los ?? field.length / 2, y: field.width / 2 };
  for (let i = 0; i < n; i++) {
    const t = Math.min(play.end, play.start + i * STEP), all = shown.map((l) => at(l, t, 99)), seen = all.filter((q): q is Sample => !!q), own = all.filter((q, k): q is Sample => !!q && off[k]), b = ballAt(info, t, field);
    // Where the ball is not known, the middle of the offence stands in for it, so the camera keeps up with the play.
    if (b) last = { x: b.x, y: b.y }; else if (own.length) last = { x: own.reduce((a, q) => a + q.x, 0) / own.length, y: own.reduce((a, q) => a + q.y, 0) / own.length };
    raw.x.push(last.x); raw.y.push(last.y); raw.lo.push(seen.length ? Math.min(...seen.map((q) => q.x)) : last.x - 8); raw.hi.push(seen.length ? Math.max(...seen.map((q) => q.x)) : last.x + 8);
  }
  const s = { x: even(raw.x, 0.5 / STEP), y: even(raw.y, 0.5 / STEP), lo: even(raw.lo, 0.6 / STEP), hi: even(raw.hi, 0.6 / STEP) };
  return (t) => { const f = Math.max(0, Math.min(n - 1.001, (t - play.start) / STEP)), i = Math.floor(f), k = f - i, g = (l: number[]) => l[i] + (l[i + 1] - l[i]) * k; return { x: g(s.x), y: g(s.y), lo: g(s.lo), hi: g(s.hi) }; };
}
