// Who snaps the ball and who takes it, from where people stand when the play starts.
/**
 * Someone at the snap: yards past the line, yards to the side, and how far they went downfield (`go`) and to either side (`drift`) in the first second.
 * Without a `side` it is not known whether they play at all. `odd` counts against them, such as a shirt from the other team.
 */
export type Stand = { d: number; r: number; go: number; drift?: number; side?: 'offence' | 'defence'; odd?: number };
export type Snap = { centre?: number; taker?: number; /** False when someone else could just as well have taken it. */ sure: boolean };

/** The centre: a teammate right in front of whoever takes the snap, at the line if possible. A line drawn a few yards off does not hide them. */
export function centreFor(all: Stand[], taker: number, line: number): number | undefined {
  const t = all[taker], off = (p: Stand) => Math.max(0, Math.abs(p.d - line) - 2.6) * 0.5 + Math.abs(p.r - t.r);
  return all.map((_, i) => i).filter((i) => i !== taker && all[i].side !== 'defence' && !(all[i].odd! > 2) && (all[i].side || all[i].go > 1.5) && all[i].d - t.d > Math.min(2, (line - t.d) * 0.6) && Math.abs(all[i].d - line) < 6 && off(all[i]) < 3.5).sort((a, b) => off(all[a]) - off(all[b]))[0];
}

/**
 * The centre stands at the line, in front of whoever takes the snap. That player stands behind the line, mostly 4 to 12 yards deep,
 * and does not set off at once.
 */
export function readSnap(all: Stand[], line: number): Snap {
  const ids = all.map((_, i) => i), gap = (i: number, k: number) => Math.abs(all[i].r - all[k].r), own = ids.filter((i) => all[i].side === 'offence' && Math.abs(all[i].d - line) < 2.6);
  // Someone at the line who runs off with the rest belongs to it, even if they were not followed for long. People watching stand still.
  const front = ids.filter((i) => own.includes(i) || (!all[i].side && !(all[i].odd! > 2) && Math.abs(all[i].d - line) < 2.6 && all[i].go > 1.5 && own.some((k) => gap(i, k) < 7)));
  // Outside the line of players there are only coaches, referees and people watching.
  const rs = front.map((i) => all[i].r), lo = Math.min(...rs), hi = Math.max(...rs);
  const list = all.flatMap((p, i) => {
    const deep = line - p.d, k = front.filter((q) => q !== i && all[q].d - p.d > Math.min(2, deep * 0.6)).sort((a, b) => gap(i, a) - gap(i, b))[0]; if (k === undefined || deep > 14 || deep < (p.side === 'offence' ? 1.2 : 4)) return [];
    // Close behind the line only counts right behind the centre and standing still, or it is a receiver.
    if (deep < 2.5 && (gap(i, k) > 2 || p.go > 1.5)) return [];
    // The centre was not always followed, so being off to one side of the nearest player only counts up to a point.
    return [{ i, k, deep, cost: Math.max(0, (4.5 - deep) * 0.7, deep - 12) + Math.min(1.5, Math.max(0, gap(i, k) - 0.8)) + Math.max(0, lo - p.r, p.r - hi) + Math.max(0, p.go) * 0.8 + Math.max(0, (p.drift ?? 0) - 1.5) * 0.5 + (p.odd ?? 0) + (p.side === 'offence' ? 0 : 0.5) }];
  }).sort((a, b) => a.cost - b.cost), top = list[0];
  if (top?.cost < 4.5) {
    // Two standing behind the line, one closer: the ball goes to the closer one, who would not wait there otherwise.
    const near = list.filter((q) => q !== top && all[q.i].side === 'offence' && q.deep < top.deep - 2 && gap(q.i, top.k) < 4.5 && Math.abs(all[q.i].go) < 1.5 && (all[q.i].drift ?? 0) < 4).sort((a, b) => a.deep - b.deep)[0], best = near ?? top;
    return { centre: centreFor(all, best.i, line) ?? centreFor(all, top.i, line), taker: best.i, sure: !near && best.cost < 2 && !(list[1]?.cost < best.cost + 1.2) };
  }
  // Nobody fits behind the line. The centre is then the one in the middle, which is only a fair guess.
  const mid = [...own].sort((a, b) => all[a].r - all[b].r); return { centre: mid.length > 2 ? mid[mid.length >> 1] : undefined, sure: false };
}
