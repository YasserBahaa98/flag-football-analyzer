// What the score board and the next play say about how a play ended. The film often does not show whether a pass was caught; the score does.
import { playInfo } from './analyze';
import { unchecked } from './again';
import type { Board, Play, Project } from './types';

/** Places are off by about this much, in yards. Somebody caught at the goal line may be in the end zone; further out only when everybody stopped there too. */
const EDGE = 1, NEAR = 3;
/** How far past midfield, in yards, a catch has to be before it surely was a new first down. */
const PAST = 2;
/** The next play is really the next one when the clock ran for less than this, in seconds. */
const NEXT = 40;
/** A board that is slow to change has done so after this many seconds of play. */
const LAG = 20;

/** Writes down what the board said. The down goes with it, unless a person has filled in another one. */
export function putBoard(p: Play, b: Board) {
  if (!p.auto) return; const old = p.auto.board, own = p.down !== undefined && p.down !== old?.down, all: Board = { ...old, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
  // A down that a person wrote stays theirs, also when the board says the same.
  if (own) delete all.down; else p.down = all.down; p.auto.board = all;
}

/** The scores that make sense together: points are never taken away again. A misread number falls out. */
export function steady(l: (Play | undefined)[]): Map<Play, [number, number]> {
  const v = l.flatMap((p) => (p?.auto?.board?.score ? [{ p, s: p.auto.board.score }] : [])), best = v.map(() => 1), from = v.map(() => -1); let top = -1;
  v.forEach((a, i) => { for (let j = 0; j < i; j++) if (v[j].s[0] <= a.s[0] && v[j].s[1] <= a.s[1] && best[j] + 1 > best[i]) { best[i] = best[j] + 1; from[i] = j; } if (top < 0 || best[i] > best[top] || (best[i] === best[top] && a.s[0] + a.s[1] < v[top].s[0] + v[top].s[1])) top = i; });
  const out = new Map<Play, [number, number]>(); for (let i = top; i >= 0; i = from[i]) out.set(v[i].p, v[i].s); return out;
}

/**
 * Turns catches that cannot have been one into drops: the ball was caught in the end zone but nobody scored, or the other team got
 * the ball after a fourth down that would have been good. Only touches what the app read itself and nobody has looked at. Says which plays changed.
 * Many videos are cut together, so plays may be missing between two that follow each other here.
 */
export function settle(proj: Project, gameId: string): Play[] {
  const l = proj.plays.filter((p) => p.gameId === gameId).sort((a, b) => a.start - b.start), score = steady(l), f = proj.field, out: Play[] = [], same = (a?: [number, number], b?: [number, number]) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  l.forEach((p, i) => {
    const next = l[i + 1], after = l[i + 2], prior = l[i - 1], a = score.get(p), c = p.auto?.board, d = next?.auto?.board, s = p.auto?.saw; if (!a || !c || !p.view?.known?.x) return;
    const info = playInfo(proj, p); if (!info.mapped || info.los === null) return;
    // How far up the field, along the way the offence was going.
    const up = (x: number) => (p.dir > 0 ? x : f.length - x), goal = f.length - f.endzone, half = f.length / 2, was = prior && score.get(prior);
    // A try after a touchdown is no first down, whatever the board still says.
    const extra = !!was && prior.offense === p.offense && a[0] + a[1] - was[0] - was[1] === 6 && (c.down ?? 1) === 1 && up(info.los) > goal - 13; if (extra && p.down !== undefined && p.down === c.down) p.down = c.down = undefined;
    if (!next || !same(a, score.get(next)) || !s || p.result !== 'complete' || !unchecked(p) || (s.pull !== undefined && !s.dead)) return;
    const line = info.players.find((q) => q.id === p.targetId)?.path, land = p.moments.catch; if (!line?.length || land === undefined || line[line.length - 1].t < land - 1) return;
    // Somebody lost just before the catch was last seen close to it.
    const ran = line.filter((q) => q.t >= land && q.t <= p.end), last = up((ran[ran.length - 1] ?? line[line.length - 1]).x), caught = up((ran[0] ?? line[line.length - 1]).x);
    const lost = next.offense !== p.offense && ![p, next].some((q) => q.auto?.doubts.includes('teams')), e = after?.auto?.board;
    // Points stay on the board, so a score that is the same later on means there were none. Two plays later no board is still behind.
    const none = lost || (same(a, after && score.get(after)) && (e?.half !== c.half || (e?.clock !== undefined && c.clock !== undefined && Math.abs(c.clock - e.clock) > LAG)));
    const empty = none && (last > goal - EDGE || (extra && !!s.dead && last > goal - NEAR));
    const soon = c.clock !== undefined && d?.clock !== undefined && c.half === d.half && c.clock >= d.clock && c.clock - d.clock < NEXT, failed = lost && (c.down ?? p.down) === 4 && soon && up(info.los) < half && caught > half + PAST;
    if (empty || failed) { p.result = s.result = 'incomplete'; s.board = true; delete s.pull; delete s.pullerId; out.push(p); }
  });
  return out;
}
