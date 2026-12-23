// The camera follows the ball, so players leave the picture and come back seconds later. Here the loose ends of the whole play
// are matched at once: every piece that nobody has yet goes to the player it fits best, or to nobody.
import type { Pt } from '../core/types';
import { tip, type Path } from './people';

export type Piece<T> = { path: Path; item: T };
type Slot = { path: Path | null; team: 0 | 1 };
export type Judge = {
  /** 0 or 1 for the two teams, undefined when the shirt does not tell. */
  team: (p: Path) => 0 | 1 | undefined;
  /** How different two shirts are, 0 to about 1. */
  gap: (a: Path, b: Path) => number;
  /** Could the camera see this place on the ground at that moment? */
  inView: (g: Pt, t: number) => boolean;
};
/** Yards a second nobody keeps up for long. */
const FAST = 8;
/** What it costs to leave a piece to nobody, and to say that it is a player who was not known yet. */
const NOBODY = 2.2, NEW = 1.6;

/** Right after and right there: then a shirt that looks different for a moment, half hidden by somebody else, does not matter. */
function goesOn(a: Path, b: Path): boolean {
  const e = a.pts[a.pts.length - 1], s = b.pts[0], dt = s.t - e.t; if (dt < -0.05 || dt > 0.3) return false;
  const p = tip(a.pts, true), q = tip(b.pts, false), k = dt / 2; return Math.hypot(p.g.x + (p.v.x + q.v.x) * k - q.g.x, p.g.y + (p.v.y + q.v.y) * k - q.g.y) < 0.5 + Math.hypot(s.g.x, s.g.y) * 0.012;
}
/** How badly `b` fits as the rest of `a`, or null when it cannot be the same person. */
function cost(a: Path, b: Path, j: Judge): number | null {
  const e = a.pts[a.pts.length - 1], s = b.pts[0], dt = s.t - e.t; if (dt < -0.3) return null;
  const out = tip(a.pts, true), into = tip(b.pts, false), d = Math.hypot(into.g.x - out.g.x, into.g.y - out.g.y), far = Math.hypot(s.g.x, s.g.y), loose = 1.2 + far * 0.03;
  if (d > loose + FAST * Math.max(0, dt)) return null;
  // People keep going the way they were heading for a while, and were coming from where they turn up. After a second or two that says little.
  const k = Math.min(Math.max(0, dt), 1.6) / 2, off = Math.hypot(out.g.x + (out.v.x + into.v.x) * k - into.g.x, out.g.y + (out.v.y + into.v.y) * k - into.g.y);
  if (goesOn(a, b)) return 0.1;
  // Whoever could have been seen all along, but was not, is probably somebody else.
  let shown = 0, n = 0; for (let t = e.t + 0.15; t < s.t - 0.1; t += 0.1, n++) { const u = (t - e.t) / dt; if (j.inView({ x: out.g.x + (into.g.x - out.g.x) * u, y: out.g.y + (into.g.y - out.g.y) * u }, t)) shown++; }
  return Math.min(1.2, off / (loose + 3 * Math.max(0, dt))) + (shown / Math.max(1, n)) * Math.min(1.2, dt * 0.6) + j.gap(a, b) * 1.6 + Math.max(0, d / Math.max(0.3, dt) - 5.5) * 0.12;
}

/**
 * Gives each player the pieces that are the rest of them. `size` is the most players a side; a team that has fewer may get
 * a new one. The choice is made for the whole play together, so one piece is never given away to the first who could take it.
 */
export function comeback(players: { path: Path; team: 0 | 1 }[], pieces: Path[], size: number, j: Judge): { paths: Path[]; added: { path: Path; team: 0 | 1 }[]; taken: Set<Path> } {
  const slots: Slot[] = players.map((p) => ({ ...p })); for (const team of [0, 1] as const) for (let k = players.filter((p) => p.team === team).length; k < size; k++) slots.push({ path: null, team });
  // The same two are compared over and over. And with very many loose ends the best answer found so far has to do.
  const met = new Map<Path, Map<Path, number | null>>(), fit = (a: Path, b: Path) => { let m = met.get(a); if (!m) met.set(a, m = new Map()); let q = m.get(b); if (q === undefined) m.set(b, q = cost(a, b, j)); return q; };
  const known = players.length, paths: (Path | null)[] = slots.map((s) => s.path), taken = new Set<Path>();
  for (const team of [0, 1] as const) {
    const mine = slots.map((_, i) => i).filter((i) => slots[i].team === team), pool = pieces.filter((p) => { const w = j.team(p); return !taken.has(p) && (w === team || (w === undefined && mine.some((i) => paths[i] && goesOn(paths[i]!, p)))); }).sort((a, b) => b.pts.length - a.pts.length).slice(0, 10).sort((a, b) => a.pts[0].t - b.pts[0].t);
    let best = { c: Infinity, who: [] as number[] }; const now = new Map<number, Path | null>(mine.map((i) => [i, paths[i]])), who: number[] = []; let left = 300000;
    const go = (n: number, c: number) => {
      if (c >= best.c || left-- < 0) return; if (n === pool.length) { best = { c, who: [...who] }; return; }
      const b = pool[n]; let fresh = false; const tries: [number, number][] = [];
      for (const i of mine) { const a = now.get(i)!; if (!a) { if (fresh) continue; fresh = true; tries.push([i, NEW]); } else { const q = fit(a, b); if (q !== null) tries.push([i, q]); } }
      for (const [i, q] of tries.sort((x, y) => x[1] - y[1])) { const a = now.get(i)!; now.set(i, b); who[n] = i; go(n + 1, c + q); now.set(i, a); }
      who[n] = -1; go(n + 1, c + NOBODY * Math.min(1, b.pts.length / 12));
    };
    go(0, 0);
    best.who.forEach((i, n) => { if (i < 0) return; const b = pool[n], a = paths[i]; taken.add(b); if (!a) paths[i] = b; else { const e = a.pts[a.pts.length - 1].t; paths[i] = { ...a, pts: [...a.pts, ...b.pts.filter((q) => q.t > e)] }; } });
  }
  return { paths: paths.slice(0, known) as Path[], added: slots.flatMap((s, i) => (i >= known && paths[i] ? [{ path: paths[i]!, team: s.team }] : [])), taken };
}
