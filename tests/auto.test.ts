import { describe, expect, it } from 'vitest';
import { invalidate, playInfo } from '../src/core/analyze';
import { ballAt } from '../src/core/ball';
import { giveName, join, split } from '../src/core/again';
import { emptyProject, type Game, type Play } from '../src/core/types';
import { poseAt, viewMap } from '../src/core/view';
import { Shot, type Made } from '../src/auto/make';
import { cutJumps } from '../src/auto/people';
import { pyramid } from '../src/auto/flow';
import { findPlays, shotStarts, stir } from '../src/auto/plays';
import { samePlay, onePerPerson, pad, toPlay } from '../src/auto/run';
import { at, smooth } from '../src/core/motion';
import { ASPECT, boxes, draw, END, ground, people, rng, SNAP, type World } from './world';

const field = { length: 70, width: 25, endzone: 10 }, HZ = 10, LAST = 7.6;
/** Runs made-up pictures through exactly what the app runs, and pairs each player it followed with the real one. */
function film(w: World, way: 1 | -1, seed = 3) {
  const who = people(way), r = rng(seed), shot = new Shot(ASPECT);
  for (let i = 0; i <= LAST * HZ; i++) { const t = i / HZ; shot.add(t, draw(w, t, 270), boxes(w, who, t, r), i % 3 ? undefined : draw(w, t, 540)); }
  const out = shot.finish({ size: 5, field }); if (!('made' in out)) throw new Error(out.why);
  const m = out.made, map = viewMap(m.view), found = m.tracks.map((k) => {
    const path = smooth(k.points.flatMap((p) => { const q = map.toField(p, p.t); return q ? [{ t: p.t, ...q }] : []; }));
    // The true person is whoever was closest in the picture most of the time.
    const votes = who.map((q) => { const d = k.points.map((p) => { const b = boxes(w, [q], p.t, () => 0.5)[0]; return b ? Math.hypot((b.x + b.w / 2 - p.x) * ASPECT, b.y + b.h - p.y) : 1; }).sort((x, y) => x - y); return d[d.length >> 1]; }), n = votes.indexOf(Math.min(...votes));
    return { ...k, path, n, real: who[n] };
  });
  return { m, who, found };
}
/** Distances between everyone at several moments, measured against the truth. This needs no agreement about where the field starts. */
function spacing(w: World, f: ReturnType<typeof film>) {
  const off: number[] = [], ratio: number[] = [];
  for (const t of [SNAP, 3.5, 4.5, 5.5]) for (const a of f.found) for (const b of f.found) { if (a.n >= b.n) continue; const p = at(a.path, t), q = at(b.path, t); if (!p || !q) continue; const A = ground(w, a.real.at(t)), B = ground(w, b.real.at(t)), real = Math.hypot(A.x - B.x, A.y - B.y); if (real < 4) continue; const got = Math.hypot(p.x - q.x, p.y - q.y); off.push(Math.abs(got - real)); ratio.push(got / real); }
  const mid = (l: number[]) => [...l].sort((x, y) => x - y)[l.length >> 1]; return { off: mid(off), ratio: mid(ratio), n: off.length };
}
const turning: World['look'] = (t) => ({ yaw: -0.12 + 0.05 * Math.max(0, t - 2), zoom: 1 + 0.02 * Math.max(0, t - 3) });

describe('from pictures to players on a field, with a camera that turns', () => {
  it('reads painted lines to within a few percent', () => {
    const w: World = { height: 5, lens: 1.2, lines: true, angle: 0.12, pitch: -0.17, look: turning }, f = film(w, 1), s = spacing(w, f);
    console.log('lines', f.m.view.method, f.m.view.height, s, f.m.snap, f.m.doubts);
    expect(f.m.view.method).toBe('lines'); expect(Math.abs(f.m.view.height / 5 - 1)).toBeLessThan(0.06); expect(Math.abs(s.ratio - 1)).toBeLessThan(0.05); expect(s.off).toBeLessThan(0.6);
    check(f, 1);
    // The sidelines and the yard lines show, but not which yard line is which. The ball lay in the middle, 1.7 yards before a line.
    const { at: spot, known } = f.m.view; expect(known).toEqual({ y: 'paint', grid: true }); expect(Math.abs(spot.y - 12.5)).toBeLessThan(0.6); expect(Math.abs(((spot.x + 1.7 + 2.5) % 5) - 2.5)).toBeLessThan(0.4); expect(f.m.doubts).toContain('yards');
  }, 60000);
  it('finds the true yard line when it can see where the field ends', () => {
    const f = film({ height: 5, lens: 1.1, lines: true, angle: 0.1, pitch: -0.17, look: turning, from: 13.2 }, 1), { at: spot, known } = f.m.view;
    expect(known).toEqual({ x: 'paint', y: 'paint', grid: true }); expect(Math.abs(spot.x - 13.2)).toBeLessThan(0.6); expect(Math.abs(spot.y - 12.5)).toBeLessThan(0.6); expect(f.m.doubts).not.toContain('yards');
  }, 60000);
  it('manages without any lines, from how tall people look, and says so', () => {
    const w: World = { height: 3, lens: 1.25, lines: false, angle: -0.08, pitch: -0.09, look: turning }, f = film(w, -1, 8), s = spacing(w, f);
    console.log('people', f.m.view.method, f.m.view.height, s, f.m.snap, f.m.doubts);
    expect(f.m.view.method).toBe('people'); expect(Math.abs(s.ratio - 1)).toBeLessThan(0.2); check(f, -1); expect(f.m.doubts).toContain('yards');
  }, 60000);
});
function check(f: ReturnType<typeof film>, way: 1 | -1) {
  expect(f.m.dir).toBe(way); expect(Math.abs(f.m.snap - SNAP)).toBeLessThan(0.45); expect(f.m.end).toBeGreaterThan(END - 1.6);
  const players = f.found.filter((k) => ['qb', 'off', 'def'].includes(k.real.role)); expect(new Set(players.map((k) => k.n)).size).toBeGreaterThanOrEqual(9); expect(f.found.length - players.length).toBeLessThanOrEqual(1);
  for (const k of players) expect(k.offence, `${k.real.role} ${k.n}`).toBe(k.real.role !== 'def');
  expect(f.found.filter((k) => k.passer).map((k) => k.real.role)).toEqual(['qb']);
  // Nobody appears to run faster than they did.
  for (const k of players) expect(Math.max(...k.path.map((p) => p.speed))).toBeLessThan(9);
}

const made = (over: Partial<Made> = {}): Made => ({
  start: 1, end: 6, snap: 2, dir: 1, doubts: [], colors: { offence: [200, 40, 40], defence: [40, 40, 200] },
  view: { method: 'lines', aspect: ASPECT, height: 5, from: { x: 0, y: 20 }, at: { x: 35, y: 12.5 }, along: { x: 1, y: 0 }, poses: [{ t: 0, r: [1, 0, 0, 0, 0.98, -0.198997, 0, 0.198997, 0.98].map((v, i) => (i === 5 ? -v * -1 : v)), f: 1.2 }, { t: 10, r: [1, 0, 0, 0, 0.98, -0.198997, 0, 0.198997, 0.98], f: 1.4 }] },
  tracks: [0, 1, 2, 3].map((i) => ({ offence: i < 2, passer: i === 0, points: Array.from({ length: 30 }, (_, k) => ({ t: 1 + k / 6, x: 0.3 + i * 0.1 + k * 0.004, y: 0.6 + i * 0.05, by: 'ai' as const })) })), ...over,
});
describe('two shots that fade into each other', () => {
  // The same play, but from 4.2 s on the picture is another one, or one picture is lost while the camera zooms in.
  const base: World = { height: 5, lens: 1.2, lines: true, angle: 0.12, pitch: -0.17, look: (t) => ({ yaw: -0.12 + 0.05 * Math.max(0, t - 2), zoom: 1 }) };
  const run = (w: World, close: boolean) => { const who = people(1), r = rng(3), n = rng(9), shot = new Shot(ASPECT); for (let i = 0; i <= LAST * HZ; i++) { const t = i / HZ, bad = i === 42, g = draw(w, t, 270), l = boxes(w, who, t, r).map((b) => (close && i > 42 ? { ...b, h: b.h * 3, y: b.y - b.h, w: b.w * 3 } : b)); shot.add(t, bad ? { ...g, d: g.d.map(() => Math.floor(n() * 255)) } : g, bad ? [] : l, i % 3 || bad ? undefined : draw(w, t, 540)); } const out = shot.finish({ size: 5, field }); return 'made' in out ? out.made : undefined; };
  it('ends the play where everybody is suddenly three times as big', () => { expect(run(base, false)!.end).toBeGreaterThan(5.5); const cut = run(base, true); if (cut) expect(cut.end).toBeLessThan(4.6); }, 60000);
  it('goes on when the camera only zoomed in', () => { const S = (t: number) => { const k = Math.max(0, Math.min(1, (t - 3.5) / 1.4)); return k * k * (3 - 2 * k); }; expect(run({ ...base, look: (t) => ({ yaw: -0.12 + 0.05 * Math.max(0, t - 2), zoom: 1 + 2 * S(t) }) }, false)!.end).toBeGreaterThan(5.5); }, 60000);
});

describe('plays the app makes by itself', () => {
  it('turns field positions into the picture and back at any moment, also between looks', () => {
    const v = made().view, m = viewMap(v);
    for (const t of [0, 3.3, 7.1, 10]) for (const p of [{ x: 30, y: 8 }, { x: 41, y: 20 }]) { const i = m.toImage(p, t)!, b = m.toField(i, t)!; expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeLessThan(1e-6); }
    const r = poseAt(v, 5).r; for (const [a, b, want] of [[0, 0, 1], [1, 1, 1], [2, 2, 1], [0, 1, 0], [1, 2, 0]]) expect(r[a] * r[b] + r[a + 3] * r[b + 3] + r[a + 6] * r[b + 6]).toBeCloseTo(want, 9);
  });
  it('counts as measured, so it can be replayed, even though the camera moved', () => {
    const p = emptyProject(), g: Game = { id: 'g', name: '', date: '', opponent: '', mappings: [] }; p.games.push(g); const play = toPlay(made(), g); play.cameraMoved = true; p.plays.push(play); invalidate();
    const i = playInfo(p, play); expect(i.mapped).toBe(true); expect(i.players.length).toBe(4); expect(i.los).toBe(35); expect(play.tracks.find((t) => t.id === play.passerId)).toBe(play.tracks[0]);
  });
  it('gives an intercepted ball to the defender it flew to, not to the one next to the receiver', () => {
    // 2 stands right beside the receiver, 3 is further off and has the ball.
    const g: Game = { id: 'g', name: '', date: '', opponent: '', mappings: [] }, m = made({ ball: { throw: 3, catch: 4, result: 'interception' } }); m.tracks[1].target = true; const by = (taker?: number) => { const q = structuredClone(m); if (taker !== undefined) q.tracks[taker].taker = true; const p = emptyProject(), play = toPlay(q, g); p.games = [g]; p.plays = [play]; invalidate(); const i = playInfo(p, play), at = () => play.tracks.findIndex((t) => (t.playerId ?? t.id) === ballAt(playInfo(p, play), 4.3, p.field)?.by); expect(i.mapped).toBe(true); return { play, at }; };
    expect(by().at()).toBe(2); const seen = by(3); expect(seen.at()).toBe(3); expect('taker' in seen.play.tracks[3]).toBe(false);
    // It stays right when they get a name, and is forgotten when somebody corrects the throw.
    giveName(seen.play, seen.play.tracks[3], 'anna'); invalidate(); expect(seen.play.auto!.saw!.takerId).toBe('anna'); expect(seen.at()).toBe(3); seen.play.moments.catch = 4.1; invalidate(); expect(seen.at()).toBe(2);
  });
  it('keeps an intercepted ball with the right defender while somebody tidies up the players', () => {
    const g: Game = { id: 'g', name: '', date: '', opponent: '', mappings: [] }, open = () => { const m = made({ ball: { throw: 3, catch: 4, result: 'interception' } }); m.tracks[1].target = true; m.tracks[3].taker = true; const p = emptyProject(), play = toPlay(m, g); p.games = [g]; p.plays = [play]; const has = () => { invalidate(); return ballAt(playInfo(p, play), 4.3, p.field)?.by; }; return { play, has, k: play.tracks }; };
    // Cut in two before the catch: the second half has the ball, not nobody.
    const a = open(); split(a.play, a.k[3], 3.4, 'later'); expect(a.has()).toBe('later');
    const b = open(); split(b.play, b.k[3], 5, 'later'); expect(b.has()).toBe(b.k[3].id);
    // Two pieces of one person, joined either way round, with and without a name.
    for (const [name, way] of [[undefined, 0], [undefined, 1], ['anna', 0], ['anna', 1]] as const) { const c = open(); split(c.play, c.k[3], 5, 'later'); const later = c.play.tracks.find((t) => t.id === 'later')!; if (name) giveName(c.play, later, name); const [k, o] = way ? [later, c.k[3]] : [c.k[3], later]; join(c.play, k, o); expect(c.play.tracks).toHaveLength(4); expect(c.has()).toBe(name ?? k.id); expect(k.points).toHaveLength(30); }
    // Whoever the pass was meant for is another question. But nobody intercepts a pass of their own team.
    const d = open(); d.play.targetId = d.k[0].id; expect(d.has()).toBe(d.k[3].id); const e = open(); e.k[3].side = e.play.offense; expect(e.has()).toBe(e.k[2].id);
    // The one it was meant for keeps this part too when the track is cut before the catch.
    const f = open(); split(f.play, f.k[1], 3.4, 'goes'); expect(f.play.targetId).toBe('goes'); expect(f.play.auto!.saw!.targetId).toBe('goes');
  });
  it('knows a team by its shirts in later plays, whoever has the ball', () => {
    const g: Game = { id: 'g', name: '', date: '', opponent: '', mappings: [], shirts: { us: [200, 40, 40], them: [40, 40, 200] } }, sides = (p: Play) => p.tracks.map((t) => t.side).join();
    expect(sides(toPlay(made(), g))).toBe('us,us,them,them'); const swapped = toPlay(made({ colors: { offence: [50, 45, 190], defence: [190, 50, 40] } }), g); expect(swapped.offense).toBe('them'); expect(sides(swapped)).toBe('them,them,us,us');
  });
  it('finds stretches where many people start running at once', () => {
    const busy = (t: number) => (t > 12 && t < 17) || (t > 40 && t < 46) ? 6 : 0.2, beats = Array.from({ length: 140 }, (_, i) => ({ t: i / 2, run: busy(i / 2), people: 12, cut: false })), l = findPlays(beats);
    expect(l.length).toBe(2); expect(Math.abs(l[0].start - 12)).toBeLessThan(1.1); expect(Math.abs(l[1].end - 46)).toBeLessThan(1.6);
    expect(findPlays(beats.map((b) => ({ ...b, run: 0.3 })))).toEqual([]);
    const p = pad(l, 70); expect(p[0].start).toBeLessThan(l[0].start - 2); expect(pad([{ start: 1, end: 5 }, { start: 5.5, end: 9 }], 9.5)).toEqual([{ start: 0, end: 5.5 }, { start: 2.5, end: 9.5 }]); // the lead-in may overlap, or the snap cannot be recognised
  });
  it('does not end a play because people start running again after the catch', () => {
    // The numbers of a real play: the throw came at 21 s and the catch at 23 s, but the replay stopped at 20.5 s. The next shot starts at 27.5 s.
    const run = [2.2, 5.4, 4.7, 3, 3.3, 2.9, 2.1, 4.5, 1.8, 1.5, 2.1, 5.4, 6.1, 7.8, 3.6, 4.4, 1.6, 2.3, 6.2, 3.4, 2.1, 1.6, 1.7, 1], quiet = Array(31).fill(0.4), beats = [...quiet, 0, ...run, ...Array(4).fill(6), ...Array(12).fill(0.3)].map((r, i) => ({ t: i / 2, run: r, people: 40, cut: i === 31, link: [31, 56].includes(i) ? 0 : 0.9 }));
    const one = pad(findPlays(beats), 33.5).find((p) => p.start <= 15.5 && p.end > 16)!; expect(one.end).toBeGreaterThan(24.5); expect(one.end).toBeLessThanOrEqual(28);
    // Two bursts far enough apart are two plays, and the first still ends before the second.
    const two = findPlays(Array.from({ length: 80 }, (_, i) => ({ t: i / 2, run: (i > 10 && i < 24) || (i > 36 && i < 50) ? 6 : 1.5, people: 12, cut: false }))); expect(two.length).toBe(2); expect(pad(two, 40)[0].end).toBeLessThanOrEqual(18.5);
  });
  it('finds a play right at the start, and one among people milling about', () => {
    const run = (t: number) => (t > 6 && t < 11 ? 5 : t > 26 && t < 30 ? 5 : t < 6 ? 0.8 : t > 18 && t < 24 ? 1.6 : 0.9), l = pad(findPlays(Array.from({ length: 90 }, (_, i) => ({ t: i / 2, run: run(i / 2), people: 20, cut: false }))), 45);
    for (const snap of [6.5, 26.5]) expect(l.some((p) => p.start <= snap - 2 && p.end >= snap + 4), JSON.stringify(l)).toBe(true);
  });
  it('counts people in a full sprint, and not those standing still', () => {
    // Patchy shirts on patchy grass; each sprinter covers almost half their own height between the two pictures.
    const r = rng(3), w = 960, h = 540, tex = Array.from({ length: 9000 }, () => r()), men = Array.from({ length: 8 }, (_, i) => ({ x: 90 + i * 105, y: 200 + (i % 3) * 70, go: i < 5 ? 26 * (i % 2 ? 1 : -1) : 0, k: i * 700 }));
    const shot = (moved: number) => { const d = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = 90 + 50 * tex[(((y / 6) | 0) * 163 + ((x / 6) | 0)) % 9000]; for (const m of men) for (let y = 0; y < 60; y++) for (let x = 0; x < 24; x++) d[(m.y + y) * w + m.x + x + moved * m.go] = 40 + 200 * tex[(m.k + ((y / 5) | 0) * 5 + ((x / 5) | 0)) % 9000]; return pyramid({ w, h, d }, 5); };
    const b = stir(shot(0), shot(1), 0.12, men.map((m) => ({ x: m.x / w, y: m.y / h, w: 24 / w, h: 60 / h })));
    expect(b.run).toBeGreaterThan(4.5); expect(b.run).toBeLessThan(5.5);
  });
  it('cuts a line that hops to another player, and keeps a fast run whole', () => {
    const mk = (l: [number, number, number][]) => ({ id: 1, pts: l.map(([t, x, y]) => ({ t, img: { x: 0, y: 0 }, g: { x, y }, h: 0.1, score: 1 })) }), run = Array.from({ length: 20 }, (_, i): [number, number, number] => [i / 10, i * 0.75, 30]);
    expect(cutJumps(mk(run)).length).toBe(1); expect(cutJumps(mk(run.map(([t, x, y]) => [t, x, t > 1 ? y + 6 : y]))).length).toBe(2);
  });
  it('keeps one box when both halves of the picture show the same person', () => {
    const b = { x: 0.48, y: 0.5, w: 0.03, h: 0.1, score: 0.8 }; expect(onePerPerson([b, { ...b, x: 0.482, score: 0.6 }, { ...b, x: 0.55 }]).length).toBe(2);
  });
});

it('edited highlights: a shot that starts just before the snap is a play, and a fade does not hide the others', () => {
  // Shots of 9 seconds. The snap comes 0 to 1 second after the cut, and one soft fade looks like a crowd sprinting.
  const beats = Array.from({ length: 108 }, (_, i) => { const t = i / 2, at = t % 9, k = Math.floor(t / 9), snap = k % 3 ? 1 : 0; return { t, run: i === 53 ? 34 : at >= snap && at < 6 ? 4.5 : 0.3, people: 20, cut: false, link: at === 0 && i ? 0.1 : at < 2 ? 0.8 : at < 6 ? 0.3 : 0.5 }; });
  expect(shotStarts(beats).map((i) => beats[i].t)).toEqual([0, 9, 18, 27, 36, 45]);
  const l = pad(findPlays(beats), 54); expect(l.length).toBeGreaterThanOrEqual(5);
  for (const k of [1, 2, 3, 4, 5]) { const w = l.find((p) => p.start >= k * 9 && p.start <= k * 9 + 1)!; expect(w).toBeDefined(); expect(w.end).toBeLessThanOrEqual(k * 9 + 9); expect(w.end).toBeGreaterThan(k * 9 + 5); }
  // A fast swing of the camera also loses the background, but settles slowly: still one shot.
  expect(shotStarts(beats.slice(0, 18).map((b, i) => ({ ...b, link: [6, 7, 8].includes(i) ? 0.1 : i === 9 ? 0.25 : i === 10 ? 0.4 : 0.5 })))).toEqual([0]);
});

it('a snap in the middle of another play is not a new play', () => {
  const a = { snap: 259.1, end: 265.4, doubts: ['teams' as const] }; expect(samePlay(a, { snap: 262.5 })).toBe(true); expect(samePlay(a, { snap: 269.5 })).toBe(false); expect(samePlay({ ...a, doubts: ['snap'] }, { snap: 262.5 })).toBe(false);
});
