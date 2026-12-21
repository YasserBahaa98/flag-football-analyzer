import { describe, expect, it } from 'vitest';
import { allInfos, forClaude, fromBackup, playsCsv, playersCsv, toBackup } from '../src/core/export';
import { betterOption, playInfo, playerStats, success, teamStats, tendencies, invalidate } from '../src/core/analyze';
import { playerFocus, practicePlan, strengths, teamFocus } from '../src/core/coach';
import { demoGames, demoProject } from '../src/demo/demo';
import { YPS_TO_MPH } from '../src/core/motion';

const proj = demoProject(), infos = allInfos(proj);

describe('analysis on the demo season', () => {
  it('measures throw depth, separation and speed close to the truth', () => {
    const sep: number[] = [], depth: number[] = [], top: number[] = [];
    demoGames().forEach((g, gi) => g.plays.forEach((p, i) => {
      const info = playInfo(proj, proj.plays.find((q) => q.id === `d${gi}p${i}`)!);
      const pos = (id: string, t: number) => { const a = p.agents.find((q) => q.playerId === id)!.path; return a[Math.min(a.length - 1, Math.round((t - a[0].t) / 0.02))]; };
      if (p.moments.throw) {
        for (const o of info.players) if (o.sepThrow !== undefined && info.players.length === 10) {
          const me = pos(o.id, p.moments.throw), d = p.agents.filter((a) => a.side !== p.offense).map((a) => pos(a.playerId, p.moments.throw!)).map((q) => Math.hypot(q.x - me.x, q.y - me.y));
          sep.push(Math.abs(o.sepThrow - Math.min(...d)));
        }
        if (p.moments.catch && info.throwAt) { const c = pos(p.targetId, p.moments.catch); depth.push(Math.abs(info.throwAt.depth - (c.x - p.losX) * p.dir)); }
      }
      for (const o of info.players) { const a = p.agents.find((q) => q.playerId === o.id)!; const t = Math.max(...a.path.filter((s) => s.t <= (p.moments.pull ?? p.end)).map((s) => s.speed)) * YPS_TO_MPH; if (t > 9 && o.path.length * 0.1 > (p.end - p.start) * 0.9) top.push(Math.abs(o.top - t) / t); }
    }));
    const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
    console.log(`room at throw: median error ${mid(sep).toFixed(2)} yd (${sep.length}), throw depth ${mid(depth).toFixed(2)} yd (${depth.length}), top speed ${(mid(top) * 100).toFixed(1)}% (${top.length})`);
    expect(mid(sep)).toBeLessThan(0.5); expect(mid(depth)).toBeLessThan(0.5); expect(mid(top)).toBeLessThan(0.1);
  });
  it('hides yard measurements without a mapping or when the camera moved', () => {
    const p = structuredClone(proj), play = p.plays[0];
    play.mappingId = undefined; const i = playInfo(p, play); expect(i.mapped).toBe(false); expect(i.players).toEqual([]); expect(i.throwAt).toBeUndefined(); expect(i.open).toBeUndefined();
    const q = structuredClone(proj); q.plays[0].cameraMoved = true; expect(playInfo(q, q.plays[0]).mapped).toBe(false);
  });
  it('estimates the line of scrimmage when it is not set', () => {
    const p = structuredClone(proj), errs = p.plays.map((q) => { const real = q.losX!; q.losX = undefined; const i = playInfo(p, q); return Math.abs((i.los ?? 99) - real); });
    expect(errs.sort((a, b) => a - b)[errs.length >> 1]).toBeLessThan(1);
  });
  it('judges success by down', () => {
    const b = { ...proj.plays[0], result: 'complete' as const, touchdown: false, toGo: 10 };
    expect(success({ ...b, down: 1, gain: 4 })).toBe(true); expect(success({ ...b, down: 3, gain: 9 })).toBe(false); expect(success({ ...b, result: 'interception' })).toBe(false);
  });
  it('gives every focus area evidence and at most three per player', () => {
    for (const p of proj.players.filter((q) => q.side === 'us')) {
      const f = playerFocus(proj, infos, p.id); expect(f.length).toBeLessThanOrEqual(3); f.forEach((x) => expect(x.plays.length).toBeGreaterThan(0));
      const s = playerStats(proj, infos, p.id);
      console.log(p.name, `| plays ${s.plays} top ${s.top?.toFixed(1)} mph dist ${s.distance?.toFixed(0)} tgt ${s.catches.length}/${s.targets.length} sep ${s.sepThrow?.toFixed(1)} pulls ${s.pulls.length}/${s.missed.length} |`, f.map((x) => `${x.title}: ${x.why}`).join(' / '), '|', strengths(s).join(' / '));
    }
    const t = teamStats(proj, infos, 'us');
    console.log('team', t.plays.length, `${t.wins}/${t.judged}`, `${t.completions}/${t.passes.length}`, t.timeToThrow, t.spacing, teamFocus(proj, infos).map((x) => x.title), tendencies(proj, infos, 'us').map((x) => `${x.text} ${x.share.toFixed(2)} n${x.n}`));
    const plan = practicePlan(proj, infos, 60); console.log(plan.map((b) => `${b.minutes} ${b.name} [${b.players}]`)); expect(plan.reduce((s, b) => s + b.minutes, 0)).toBeLessThanOrEqual(60);
  });
  it('exports safely and restores a backup', () => {
    const p = structuredClone(proj); p.players[0].name = '=HYPERLINK("x")'; p.plays[0].call = 'A, "B"'; invalidate();
    expect(playersCsv(p, allInfos(p))).toContain(`"'=HYPERLINK(""x"")"`); expect(playsCsv(p, allInfos(p))).toContain('"A, ""B"""');
    expect(fromBackup(toBackup(proj)).plays).toEqual(JSON.parse(JSON.stringify(proj.plays))); expect(() => fromBackup('{"a":1}')).toThrow(/not a backup/);
  });
  it('keeps names out of the Claude text unless asked', () => {
    const t = forClaude(proj, infos, 'What next?'); for (const p of proj.players.filter((q) => q.side === 'us')) expect(t).not.toContain(p.name);
    expect(forClaude(proj, infos, 'What next?', undefined, false)).toContain('Sam Rivera');
  });
});

it('room is left out when too few defenders were followed', () => {
  const proj = demoProject(), play = proj.plays.find((p) => playInfo(proj, p).open?.length)!;
  const other = play.offense === 'us' ? 'them' : 'us';
  let kept = 0;
  play.tracks = play.tracks.filter((t) => t.side !== other || kept++ < 1);
  invalidate();
  const info = playInfo(proj, play);
  expect(info.open).toEqual([]);
  expect(info.fewDefenders?.defenders).toBe(1);
  expect(betterOption(info)).toBeNull();
});
