import { unchecked } from './again';
import { fieldMap } from './homography';
import { at, between, burst, distance, smooth, topSpeed, YPS_TO_MPH, type Sample } from './motion';
import { nameRoute, type Route } from './routes';
import type { Play, Project, Pt, Side } from './types';
import { around, onPitch, unseenSpans, type Look, type Span } from './unseen';
import { viewMap } from './view';

/** Position from the offence's point of view: depth past the line of scrimmage, and yards right of the middle. */
export type Rel = { depth: number; right: number };

export type PlayerInPlay = {
  id: string; side: Side; path: Sample[]; /** The path as it is drawn, when nobody can have been in a gap where a straight line would put them. Never used for numbers. */ shown?: Sample[]; /** When nobody saw them in the video. */ unseen?: Span[]; distance: number; top: number; burst: number;
  route?: Route; routePath?: Rel[]; breakDepth?: number;
  sepThrow?: number; sepCatch?: number; slowdown?: number;
};
export type PlayInfo = {
  /** What the camera showed, when the app followed it. */ look?: Look;
  play: Play; mapped: boolean; los: number | null; losGuessed: boolean; players: PlayerInPlay[];
  rel: (p: Pt) => Rel; timeToThrow?: number;
  throwAt?: { depth: number; right: number };
  yac?: number; gain?: number; success?: boolean; spacing?: number; deepDefenders?: number;
  open?: { id: string; sep: number; depth: number }[];
  /** Room is left out because fewer defenders than receivers were followed, so players would look more open than they were. */
  fewDefenders?: { defenders: number; receivers: number };
  /** Set when the end of the play was filled in from what the app saw, only to be shown (see pull.ts). */
  ending?: 'pull' | 'goal';
};

const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
export const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined);

let cache = new WeakMap<Play, { key: unknown; info: PlayInfo }>();
let epoch = {};
/** Call after any edit so numbers are recalculated. */
export const invalidate = (play?: Play) => { if (play) cache.delete(play); else { cache = new WeakMap(); epoch = {}; } };

export function playInfo(proj: Project, play: Play): PlayInfo {
  const hit = cache.get(play);
  if (hit && hit.key === epoch) return hit.info;
  const info = build(proj, play);
  cache.set(play, { key: epoch, info });
  return info;
}

/** Did the app measure this play from the picture, and not from a field matched by hand? */
const followed = (proj: Project, play: Play) => !!play.view && (!!play.cameraMoved || !fieldMap(proj.games.find((g) => g.id === play.gameId)?.mappings.find((m) => m.id === play.mappingId)));
export function pathsOf(proj: Project, play: Play) {
  const game = proj.games.find((g) => g.id === play.gameId);
  const map = fieldMap(game?.mappings.find((m) => m.id === play.mappingId));
  // A field matched by hand wins, as long as the camera stood still. Otherwise use what the app measured from the picture.
  if ((!map || play.cameraMoved) && play.view) {
    const v = viewMap(play.view);
    return play.tracks.map((track) => ({ track, path: track.points.flatMap((q) => { const p = v.toField(q, q.t); return p ? [{ t: q.t, ...p }] : []; }) }))
      .filter((q) => q.path.length > 1).map((q) => ({ track: q.track, path: smooth(q.path), line: q.path }));
  }
  if (!map || play.cameraMoved) return null;
  return play.tracks.filter((t) => t.points.length > 1)
    .map((t) => { const line = t.points.map((q) => ({ t: q.t, ...map.toField(q) })); return { track: t, path: smooth(line), line }; });
}

function build(proj: Project, play: Play): PlayInfo {
  const mid = proj.field.width / 2, m = play.moments;
  const base: PlayInfo = { play, mapped: false, los: play.losX ?? null, losGuessed: false, players: [], rel: () => ({ depth: 0, right: 0 }), gain: play.gain };
  if (m.snap !== undefined && m.throw !== undefined && m.throw > m.snap) base.timeToThrow = m.throw - m.snap;
  base.success = success(play);
  const paths = pathsOf(proj, play);
  if (!paths) return base;

  const snap = m.snap ?? play.start, end = m.pull ?? play.end;
  let los = play.losX ?? null, losGuessed = false;
  if (los === null) {
    // The offence lines up behind the ball, so its most advanced feet at the snap mark the line.
    const x = paths.filter((p) => p.track.side === play.offense).map((p) => at(p.path, snap)?.x).filter((v): v is number => v !== undefined);
    if (x.length >= 3) { los = play.dir > 0 ? Math.max(...x) : Math.min(...x); losGuessed = true; }
  }
  const zero = los ?? 0;
  const rel = (p: Pt): Rel => ({ depth: (p.x - zero) * play.dir, right: -(p.y - mid) * play.dir });
  const look = followed(proj, play) ? viewMap(play.view!).toImage : undefined, info: PlayInfo = { ...base, mapped: true, los, losGuessed, rel, look };

  const named = paths.filter((p) => p.track.side);
  const def = named.filter((p) => p.track.side !== play.offense);
  const receivers = named.filter((p) => p.track.side === play.offense && (p.track.playerId ?? p.track.id) !== play.passerId);
  const seenAt = (l: typeof named, t: number) => l.map((q) => at(q.path, t)).filter((q): q is Sample => !!q);
  const sepAt = (path: Sample[], t?: number) => {
    const me = t === undefined ? null : at(path, t);
    if (!me) return undefined;
    const d = seenAt(def, t!);
    return d.length && d.length >= seenAt(receivers, t!).length ? Math.min(...d.map((q) => Math.hypot(q.x - me.x, q.y - me.y))) : undefined;
  };
  const isRun = play.result === 'run';
  info.players = named.map(({ track, path, line }) => {
    const live = between(path, snap, end + 0.3), id = track.playerId ?? track.id;
    const unseen = unseenSpans(track.points, line, !!play.auto), p: PlayerInPlay = { id, side: track.side!, path, distance: distance(live), top: topSpeed(live) * YPS_TO_MPH, burst: burst(live), unseen }, drawn = onPitch(look ? around(path, unseen, look, proj.field) : path, proj.field); if (drawn !== path) p.shown = drawn;
    if (track.side === play.offense && !isRun && id !== play.passerId && los !== null) {
      const stop = m.catch ?? (m.throw !== undefined ? Math.min(m.throw + 0.8, play.end) : play.end);
      const r = between(path, snap, stop);
      if (r.length > 8) {
        const s = r.map(rel), first = s[0], inward = first.right > 0 ? -1 : 1;
        const named = nameRoute(s.map((q) => ({ depth: q.depth - first.depth, inside: (q.right - first.right) * inward })));
        p.route = named.route; p.routePath = s;
        if (named.breakAt) {
          p.breakDepth = s[named.breakAt].depth;
          const t = r[named.breakAt].t, before = topSpeed(between(path, t - 1.2, t - 0.1)), low = Math.min(...between(path, t - 0.3, t + 0.5).map((q) => q.speed));
          if (before > 3) p.slowdown = 1 - low / before;
        }
      }
      p.sepThrow = sepAt(path, m.throw);
      p.sepCatch = sepAt(path, m.catch);
    }
    return p;
  });

  const target = info.players.find((p) => p.id === play.targetId);
  const landing = m.catch ?? (m.throw !== undefined ? m.throw + 0.9 : undefined);
  if (!isRun && los !== null && target && landing !== undefined) {
    const s = at(target.path, Math.min(landing, play.end), 0.5);
    if (s) info.throwAt = rel(s);
  }
  // After an interception somebody else had the flag that came off.
  if (target && m.pull !== undefined && los !== null && play.result !== 'interception') {
    const s = at(target.path, m.pull, 0.5);
    if (s) {
      const d = rel(s).depth;
      if (info.gain === undefined) info.gain = Math.round(d);
      if (m.catch !== undefined && info.throwAt) info.yac = Math.max(0, d - info.throwAt.depth);
    }
  }
  info.success = success({ ...play, gain: info.gain });
  if (m.throw !== undefined && !isRun) {
    const rec = info.players.filter((p) => p.side === play.offense && p.sepThrow !== undefined);
    info.open = rec.map((p) => ({ id: p.id, sep: p.sepThrow!, depth: rel(at(p.path, m.throw!)!).depth })).sort((a, b) => b.sep - a.sep);
    const spots = seenAt(receivers, m.throw), defenders = seenAt(def, m.throw).length;
    if (spots.length && defenders < spots.length) info.fewDefenders = { defenders, receivers: spots.length };
    const gaps = spots.map((a) => Math.min(...spots.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    if (spots.length >= 3) info.spacing = mean(gaps);
  }
  if (los !== null && def.length >= 4) {
    const depths = def.map((q) => at(q.path, snap)).filter((q): q is Sample => !!q).map((q) => rel(q).depth);
    info.deepDefenders = depths.filter((d) => d >= 9).length;
  }
  return info;
}

/** A down is a success if it gains 40% of the yards needed on 1st, 60% on 2nd, all of them on 3rd and 4th. */
export function success(p: Play): boolean | undefined {
  if (!p.result || p.result === 'penalty' || unchecked(p)) return undefined;
  if (p.touchdown) return true;
  if (p.result === 'interception' || p.result === 'incomplete' || p.result === 'sack') return false;
  if (p.gain === undefined || !p.down || !p.toGo) return undefined;
  return p.gain >= p.toGo * (p.down === 1 ? 0.4 : p.down === 2 ? 0.6 : 1);
}

export type Tally = { label: string; plays: Play[]; judged: number; wins: number; yards?: number };
export function tally(infos: PlayInfo[], key: (p: PlayInfo) => string | undefined): Tally[] {
  const m = new Map<string, PlayInfo[]>();
  for (const i of infos) { const k = key(i); if (k) m.set(k, [...(m.get(k) ?? []), i]); }
  return [...m].map(([label, l]) => ({
    label, plays: l.map((i) => i.play), judged: l.filter((i) => i.success !== undefined).length,
    wins: l.filter((i) => i.success).length, yards: mean(l.map((i) => i.gain).filter((g): g is number => g !== undefined)),
  })).sort((a, b) => b.plays.length - a.plays.length);
}

export type Zone = 'Behind or short (under 5)' | 'Middle (5 to 12)' | 'Deep (over 12)';
export const zoneOf = (depth: number): Zone => (depth < 5 ? 'Behind or short (under 5)' : depth <= 12 ? 'Middle (5 to 12)' : 'Deep (over 12)');
export const laneOf = (right: number, width: number) => (right < -width / 6 ? 'Left' : right > width / 6 ? 'Right' : 'Middle');

export type TeamStats = ReturnType<typeof teamStats>;
export function teamStats(proj: Project, infos: PlayInfo[], side: Side) {
  const off = infos.filter((i) => i.play.offense === side);
  const told = off.filter((i) => !unchecked(i.play)), passes = told.filter((i) => ['complete', 'incomplete', 'interception'].includes(i.play.result ?? ''));
  const judged = off.filter((i) => i.success !== undefined);
  const nums = (f: (i: PlayInfo) => number | undefined, l = off) => l.map(f).filter((v): v is number => v !== undefined);
  return {
    plays: off, passes, judged: judged.length, wins: judged.filter((i) => i.success).length,
    completions: passes.filter((i) => i.play.result === 'complete').length,
    yards: mean(nums((i) => i.gain)), touchdowns: off.filter((i) => i.play.touchdown).length,
    interceptions: passes.filter((i) => i.play.result === 'interception').length,
    timeToThrow: mean(nums((i) => i.timeToThrow, told)), spacing: mean(nums((i) => i.spacing, told)), yac: mean(nums((i) => i.yac, told)),
    byCall: tally(off, (i) => i.play.call), byFormation: tally(off, (i) => i.play.formation),
    byDown: tally(off, (i) => (i.play.down ? `${['1st', '2nd', '3rd', '4th'][i.play.down - 1]} down` : undefined)).sort((a, b) => a.label.localeCompare(b.label)),
    byLook: tally(off, (i) => i.play.look),
    throws: passes.filter((i) => i.throwAt).map((i) => ({ ...i.throwAt!, play: i.play })),
  };
}

export type Tendency = { text: string; share: number; n: number; plays: Play[] };
/** Habits an opponent could spot: one choice at least 60% of the time over 4 or more plays. */
export function tendencies(proj: Project, infos: PlayInfo[], side: Side): Tendency[] {
  const off = infos.filter((i) => i.play.offense === side && !unchecked(i.play)), out: Tendency[] = [];
  const scan = (when: string, l: PlayInfo[], what: (i: PlayInfo) => string | undefined, say: (v: string) => string) => {
    const known = l.filter((i) => what(i) !== undefined);
    if (known.length < 4) return;
    const groups = new Map<string, PlayInfo[]>();
    known.forEach((i) => groups.set(what(i)!, [...(groups.get(what(i)!) ?? []), i]));
    const [value, best] = [...groups].sort((a, b) => b[1].length - a[1].length)[0];
    if (best.length / known.length >= 0.6) out.push({ text: `${when}, ${say(value)}`, share: best.length / known.length, n: known.length, plays: best.map((i) => i.play) });
  };
  const lane = (i: PlayInfo) => (i.throwAt ? laneOf(i.throwAt.right, proj.field.width) : undefined);
  const zone = (i: PlayInfo) => (i.throwAt ? zoneOf(i.throwAt.depth) : undefined);
  const who = (i: PlayInfo) => i.play.targetId;
  const groups: [string, PlayInfo[]][] = [
    ['Overall', off], ...[1, 2, 3, 4].map((d): [string, PlayInfo[]] => [`On ${['1st', '2nd', '3rd', '4th'][d - 1]} down`, off.filter((i) => i.play.down === d)]),
    ...[...new Set(off.map((i) => i.play.formation).filter(Boolean))].map((f): [string, PlayInfo[]] => [`From ${f}`, off.filter((i) => i.play.formation === f)]),
  ];
  const name = (id: string) => proj.players.find((p) => p.id === id)?.name ?? 'one player';
  for (const [when, l] of groups) {
    scan(when, l, lane, (v) => (v === 'Middle' ? 'throws go over the middle' : `throws go to the ${v.toLowerCase()}`));
    scan(when, l, zone, (v) => (v.startsWith('Deep') ? 'throws go deep' : v.startsWith('Middle') ? 'throws are 5 to 12 yards downfield' : 'throws are short'));
    scan(when, l, who, (v) => `the ball goes to ${name(v)}`);
  }
  return out.sort((a, b) => b.share * Math.sqrt(b.n) - a.share * Math.sqrt(a.n)).slice(0, 6);
}

export type PlayerStats = ReturnType<typeof playerStats>;
export function playerStats(proj: Project, infos: PlayInfo[], id: string) {
  const mine = infos.map((i) => ({ i, me: i.players.find((p) => p.id === id) }));
  const seen = mine.filter((q) => q.me) as { i: PlayInfo; me: PlayerInPlay }[];
  const targets = infos.filter((i) => i.play.targetId === id && !unchecked(i.play) && i.play.result && ['complete', 'incomplete', 'interception'].includes(i.play.result));
  const catches = targets.filter((i) => i.play.result === 'complete');
  const passes = infos.filter((i) => i.play.passerId === id && !unchecked(i.play) && ['complete', 'incomplete', 'interception'].includes(i.play.result ?? ''));
  const pulls = infos.filter((i) => i.play.pullerId === id), missed = infos.filter((i) => i.play.missedPullIds?.includes(id));
  const val = (f: (q: { i: PlayInfo; me: PlayerInPlay }) => number | undefined) => seen.map(f).filter((v): v is number => v !== undefined);
  const routes = seen.filter((q) => q.me.route && q.me.route !== 'Short');
  const tops = val((q) => q.me.top);
  return {
    id, seen, plays: new Set([...seen.map((q) => q.i.play), ...targets.map((i) => i.play), ...passes.map((i) => i.play), ...pulls.map((i) => i.play)]).size,
    top: tops.length ? Math.max(...tops) : undefined, topPlay: seen.find((q) => q.me.top === Math.max(...tops))?.i.play,
    distance: seen.length ? val((q) => q.me.distance).reduce((a, b) => a + b, 0) : undefined, burst: tops.length ? Math.max(...val((q) => q.me.burst)) : undefined,
    targets, catches, yards: catches.reduce((s, i) => s + (i.gain ?? 0), 0), yac: mean(catches.map((i) => i.yac).filter((v): v is number => v !== undefined)),
    sepThrow: mean(val((q) => q.me.sepThrow)), sepCatch: mean(targets.map((i) => i.players.find((p) => p.id === id)?.sepCatch).filter((v): v is number => v !== undefined)),
    routes, byRoute: [...new Set(routes.map((q) => q.me.route!))].map((r) => {
      const l = routes.filter((q) => q.me.route === r);
      return { route: r, runs: l, sep: mean(l.map((q) => q.me.sepThrow).filter((v): v is number => v !== undefined)), depth: med(l.map((q) => q.me.breakDepth ?? NaN).filter(Number.isFinite)) };
    }).sort((a, b) => b.runs.length - a.runs.length),
    passes, passComplete: passes.filter((i) => i.play.result === 'complete').length, picks: passes.filter((i) => i.play.result === 'interception').length,
    timeToThrow: mean(passes.map((i) => i.timeToThrow).filter((v): v is number => v !== undefined)),
    pulls, missed,
    comments: infos.flatMap((i) => i.play.comments.filter((c) => c.playerId === id).map((c) => ({ play: i.play, comment: c }))),
  };
}

/** Passes where a teammate had clearly more room than the chosen target. */
export function betterOption(i: PlayInfo): { id: string; sep: number; targetSep: number } | null {
  if (unchecked(i.play)) return null; const target = i.open?.find((o) => o.id === i.play.targetId), best = i.open?.[0];
  return target && best && best.id !== target.id && best.sep - target.sep > 2.5 && best.depth > 0 ? { id: best.id, sep: best.sep, targetSep: target.sep } : null;
}
