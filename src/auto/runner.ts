// After a catch in a crowd the player tracker may go on with the wrong one of two teammates. Whoever has the ball runs on.
import { at, type Sample } from '../core/motion';
import type { Pt } from '../core/types';
import type { Path } from './people';

type Who = { path: Path; team: 0 | 1 };
const spot = (p: Path, t: number): Pt | null => { const l = p.pts.filter((q) => q.score > 0 && Math.abs(q.t - t) < 0.25); return l.length ? l.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).g : null; };
/** Yards a second between two moments, straight from the first place to the last. Zigzags of the box do not count. */
const pace = (p: Path, a: number, b: number) => { const l = p.pts.filter((q) => q.score > 0 && q.t >= a && q.t <= b), e = l[l.length - 1]; return l.length > 4 && e.t - l[0].t > 0.6 ? Math.hypot(e.g.x - l[0].g.x, e.g.y - l[0].g.y) / (e.t - l[0].t) : null; };

/**
 * Looks for this picture: a teammate is lost, and the catcher `on` ends up in the very same place. Then the "catcher" stands around, while somebody in
 * the same shirt, whom nobody follows, runs off from that spot. The one who runs is the catcher, the one who stands is the teammate.
 * `mate` says who wears the catcher's shirt. Gives both their new paths, or null when it is not as clear as that.
 */
export function runsOn(all: Who[], on: number, caught: number, paths: Path[], mate: (p: Path) => boolean): { mate: number; runner: Path; other: Path } | null {
  const own = all[on].path, has = new Set(all.flatMap((a) => a.path.pts)), loose = paths.filter((p) => mate(p) && !p.pts.some((q) => has.has(q))); let best: { mate: number; e: number; p: Path; go: number } | null = null;
  for (let k = 0; k < all.length; k++) {
    if (k === on || all[k].team !== all[on].team) continue; const seen = all[k].path.pts.filter((q) => q.score > 0), last = seen[seen.length - 1]; if (!last || last.t < caught - 0.3) continue;
    // Where the teammate stood just before, as the very last sighting in a crowd is often half of somebody else.
    const l = seen.filter((q) => q.t > last.t - 0.6), mid = l[l.length >> 1].g, met = spot(own, last.t); if (!met) continue;
    for (const p of loose) {
      const s = p.pts[0], dt = s.t - last.t; if (dt < 0 || dt > 2 || Math.hypot(s.g.x - met.x, s.g.y - met.y) > 2 + 7 * dt) continue;
      if (!own.pts.some((q) => q.score > 0 && q.t > last.t - 0.3 && q.t < s.t + 0.3 && Math.hypot(q.g.x - mid.x, q.g.y - mid.y) < 2.5)) continue;
      const go = pace(p, s.t, s.t + 1.2), stay = pace(own, s.t, s.t + 1.2); if (go === null || stay === null || stay > 2 || go < stay + 2) continue;
      if (!best || go > best.go) best = { mate: k, e: last.t, p, go };
    }
  }
  if (!best) return null; const { e, p } = best, a = all[best.mate].path;
  return { mate: best.mate, runner: { ...own, pts: [...own.pts.filter((q) => q.t <= e), ...p.pts] }, other: { ...a, pts: [...a.pts.filter((q) => q.t <= e), ...own.pts.filter((q) => q.t > e)] } };
}

/**
 * Did everybody else nearly stop within a second of the catch? Then the play was over: the ball was dropped, or the flag was pulled at
 * once, or it was a touchdown. The first is easily missed by looking at the ball alone, so it is worth asking about.
 */
export function wentDead(lines: Sample[][], on: number, caught: number): boolean {
  const go = lines.flatMap((l, i) => { const a = i === on ? null : at(l, caught + 0.7, 0.1), b = a && at(l, caught + 1.4, 0.1); return a && b ? [Math.hypot(b.x - a.x, b.y - a.y) / 0.7] : []; });
  return go.length >= 4 && go.reduce((x, y) => x + y, 0) / go.length < 1.55;
}
