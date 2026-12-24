// Puts plays where they belong on the pitch. A play is only ever moved as a whole: never turned, bent or squeezed.
import type { Field, Play, Pt, View } from './types';
import { viewMap } from './view';

/** Everyone's positions along one direction of the field. */
type Lines = number[][];
/** How far people are past the edges, on average, if the field runs from `from` to `from + size`. One person far out counts for 3 yards at most: that is a spectator, not a reason to move the play. */
const over = (l: Lines, from: number, size: number) => l.reduce((a, p) => a + Math.min(3, p.reduce((s, v) => s + Math.max(0, from - 0.3 - v, v - from - size - 0.3), 0) / p.length), 0) / Math.max(1, l.length);
/** This many yards outside, on average over everybody, is no longer a few people who stepped out. */
const ASTRAY = 0.7;
/** The least movement (in steps) that brings people inside. Someone who really stepped out stays out if moving everyone would not help. */
export function shift(l: Lines, size: number, step = 0.25, reach = 40): number {
  let best = 0, c = over(l, 0, size); for (let i = 1; i * step <= reach; i++) for (const d of [i * step, -i * step]) { const k = over(l, -d, size) + Math.abs(d) * 0.01; if (k < c - 1e-9) { c = k; best = d; } } return best;
}

const axes = (v: View) => ({ x: v.from.x * v.along.x + v.from.y * v.along.y, y: -v.from.x * v.along.y + v.from.y * v.along.x });
/** Where on the field the camera stood, going by where the play is put. */
export const foot = (v: View): Pt => { const a = axes(v); return { x: v.at.x - a.x, y: v.at.y - a.y }; };
/** Everyone's places measured from the camera's foot, during the play itself. */
function seen(p: Play, k: 'x' | 'y'): Lines {
  const v = p.view!, m = viewMap(v), f = foot(v), from = p.moments.snap ?? p.start;
  return p.tracks.filter((t) => t.side && !t.off).map((t) => t.points.filter((q) => q.t >= from - 0.5 && q.t <= p.end).filter((_, i) => i % 3 === 0).flatMap((q) => { const g = m.toField(q, q.t); return g ? [g[k] - f[k]] : []; })).filter((l) => l.length > 3);
}
/** Read from the paint, here or in another play from the same spot; not only worked out. */
const known = (v?: View) => !!v?.known && v.method === 'lines' && [v.known.x, v.known.y].every((h) => h === 'paint' || h === 'camera');
const med = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

/** Moves a play so that the camera stood at `to` on the field. */
function stand(p: Play, k: 'x' | 'y', to: number, how?: 'camera' | 'plays') {
  const v = p.view!, d = to - foot(v)[k]; if (Math.abs(d) < 0.2 && v.known && v.known[k] === how) return; const far = Number((v.at[k] + d).toFixed(3)); if (k === 'x' && p.losX !== undefined) p.losX = Number((p.losX + d).toFixed(3)); p.view = { ...v, at: { ...v.at, [k]: far }, known: { ...v.known, [k]: how } };
}
/** Someone who stands past a sideline from before the snap to the end is a coach or a spectator, not a player. Anyone who steps out during the play stays in it. */
function outside(p: Play, field: Field) {
  const v = p.view!, m = viewMap(v), from = (p.moments.snap ?? p.start) - 0.5;
  for (const t of p.tracks) {
    if (!t.side || t.off || t.playerId || t.id === p.passerId || !v.known?.y) continue;
    const l = t.points.filter((q) => q.t >= from && q.t <= p.end).flatMap((q) => { const g = m.toField(q, q.t); return g ? [Math.max(-g.y, g.y - field.width)] : []; }); if (l.length > 3 && l.filter((d) => d > 1).length > l.length * 0.9) { t.off = t.side; t.side = undefined; }
  }
}

/**
 * Places the plays of one game. Most cameras stand still between plays, so what one play shows of the
 * lines holds for the others, and all plays together show where the pitch must be. Safe to repeat. Gives back the plays that changed.
 */
export function placePlays(all: Play[], field: Field): Play[] {
  const plays = all.filter((p) => p.view && p.auto && (!p.mappingId || p.cameraMoved)).sort((a, b) => a.start - b.start); if (!plays.length) return []; const was = plays.map((p) => p.view);
  const tall = med(plays.map((p) => p.view!.height)), near = plays.filter((p) => Math.abs(Math.log(p.view!.height / tall)) < 0.06), sided = (p: Play) => p.tracks.map((t) => [t.side, t.off].join()).join(), sides = plays.map(sided);
  for (const p of plays) for (const t of p.tracks) if (t.off && !t.side) { t.side = t.off; t.off = undefined; }
  for (const k of ['y', 'x'] as const) {
    const size = k === 'x' ? field.length : field.width, sure = near.filter((p) => p.view!.known?.[k] === 'paint').map((p) => foot(p.view!)[k]), m = med(sure); let spot: number | undefined, how: 'camera' | 'plays' = 'camera';
    if (sure.length > 1 && sure.filter((s) => Math.abs(s - m) < 1.5).length > sure.length * 0.6) spot = m;
    else if (near.length > 4) {
      // Nobody has seen the lines. If the camera stood still, there is only one place for the pitch that holds everyone in every play, with no play starting in an end zone.
      const lines = near.filter((p) => p.view!.method === 'lines'), l = lines.flatMap((p) => seen(p, k)), balls = k === 'x' ? lines.map((p) => [p.view!.at.x - foot(p.view!).x]) : [];
      const tries = Array.from({ length: 481 }, (_, i) => i * 0.25 - 90).map((from) => ({ from, c: over(l, from, size) + over(balls, from + field.endzone, size - 2 * field.endzone) })), least = Math.min(...tries.map((q) => q.c)), fit = tries.filter((q) => q.c < least + 0.01), lo = fit[0].from, hi = fit[fit.length - 1].from;
      if (l.length > 20 && least < 0.4 && hi - lo < (k === 'x' ? 12 : 4)) { spot = -(lo + hi) / 2; how = 'plays'; }
    }
    // Paint can be misread. When the plays right before and after agree with all the others, the camera did not move for just this one.
    const read = near.filter((p) => p.view!.known?.[k] === 'paint'), odd = (p: Play) => { const i = read.indexOf(p), a = read[i - 1], b = read[i + 1], far = (q: Play) => Math.abs(foot(q.view!)[k] - m); return sure.length > 4 && spot === m && far(p) > 1.5 && !!a && !!b && far(a) < 1.5 && far(b) < 1.5; }, wrong = new Set(read.filter(odd));
    for (const p of plays) {
      const v = p.view!; if (v.known?.[k] === 'paint' && !wrong.has(p)) continue; const f = foot(v)[k], grid = k === 'x' && v.known?.grid;
      if (spot !== undefined && near.includes(p)) { const d = grid ? 5 * Math.round((spot - f) / 5) : spot - f; const l = seen(p, k).map((q) => q.map((s) => s + f + d)), off = v.method === 'people' ? shift(l, size, grid ? 5 : 0.25) : 0;
        // Without lines the camera's direction was worked out from the people alone. When that puts them well off the pitch, it is the direction that is wrong, not the people.
        if (off && over(l, 0, size) - over(l, -off, size) > ASTRAY) stand(p, k, f + d + off); else stand(p, k, f + d, Math.abs(f + d - spot) < 1.3 && v.method === 'lines' ? how : 'plays'); continue; }
      // On its own: no further than needed.
      stand(p, k, f + shift(seen(p, k).map((l) => l.map((q) => q + f)), size, grid ? 5 : 0.25));
    }
  }
  plays.forEach((p, i) => {
    outside(p, field); const sure = known(p.view), d = p.auto!.doubts;
    if (sure && d.includes('yards')) p.auto = { ...p.auto!, doubts: d.filter((q) => q !== 'yards') }; else if (!sure && (!was[i]!.known || known(was[i])) && !d.includes('yards')) p.auto = { ...p.auto!, doubts: [...d, 'yards'] };
  });
  return plays.filter((p, i) => p.view !== was[i] || sided(p) !== sides[i]);
}
