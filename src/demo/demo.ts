import { FIELDS, type Mapping, type Player, type Play, type Project, type TrackPoint } from '../core/types';
import { landmarks } from '../core/homography';
import { ASPECT, project, type Cam } from './camera';
import { rng, simPlay, type Defence, type Roster, type SimPlay } from './sim';

const US: [string, string, string][] = [
  ['Sam Rivera', '7', 'QB'], ['Kai Okafor', '3', 'C'], ['Jo Park', '11', 'WR'], ['Alex Moreau', '14', 'WR'],
  ['Remy Diaz', '22', 'WR'], ['Noor Haddad', '5', 'DB'], ['Charlie Webb', '9', 'R'], ['Tay Lindqvist', '18', 'S'],
];
const THEM = ['12', '1', '8', '21', '4'];
export const DEMO_CAMS: Cam[] = [
  { x: 24, y: -24, z: 6, aimX: 24, aimY: 22, fov: 70 },
  { x: 46, y: -24, z: 6, aimX: 46, aimY: 22, fov: 70 },
];
export const demoField = { ...FIELDS.ifaf.field };

const speeds: Record<string, number> = { u0: 6.4, u1: 6.9, u2: 8.3, u3: 7.7, u4: 8, u5: 7.9, u6: 7.6, u7: 7.8 };
const crafts: Record<string, number> = { u1: 0.5, u2: 0.62, u3: 0.12, u4: 0.55, u5: 0.6, u6: 0.25, u7: 0.55 };

const SCRIPT = ['Slants', 'Mesh', 'Verticals', 'Flood', 'Jet sweep', 'Smash', 'Levels', 'Slants', 'Mesh', 'Flood', 'Verticals', 'Jet sweep'];

export type DemoGame = { name: string; opponent: string; date: string; plays: SimPlay[]; duration: number };

export const camFor = (p: { dir: 1 | -1; losX: number }) => (p.dir > 0 ? (p.losX < 28 ? 0 : 1) : p.losX > 42 ? 1 : 0);

let built: DemoGame[] | null = null;
export function demoGames(): DemoGame[] {
  if (built) return built;
  const info = [['Comets', '2026-10-03'], ['Harbour Hawks', '2026-10-17'], ['Red Kites', '2026-11-07']];
  return (built = info.map(([opponent, date], g) => {
    const rand = rng(41 + g * 97), plays: SimPlay[] = [];
    let t = 1.5, call = g * 3;
    const off: Roster = { QB: 'u0', C: 'u1', L: 'u2', R: 'u3', S: 'u4' }, def: Defence = { rush: 'u6', cb1: 'u5', cb2: 'u2', lb: 'u4', fs: 'u7' };
    const tOff: Roster = { QB: 't0', C: 't1', L: 't2', R: 't3', S: 't4' }, tDef: Defence = { rush: 't0', cb1: 't1', cb2: 't2', lb: 't3', fs: 't4' };
    const drive = (us: boolean, dir: 1 | -1, max: number) => {
      const own = dir > 0 ? demoField.endzone : demoField.length - demoField.endzone;
      let x = own + dir * 5, down = 1, over = false;
      for (let n = 0; n < max && !over; n++) {
        const mid = demoField.length / 2, past = (x - mid) * dir >= 0;
        const toGo = Math.max(1, Math.round(Math.abs((past ? own + dir * 50 : mid) - x)));
        const p = simPlay({
          rand, field: demoField, t0: t, offense: us ? 'us' : 'them', dir, losX: x, down, toGo,
          call: SCRIPT[call++ % SCRIPT.length], formation: down === 3 || rand() < 0.35 ? 'Trips' : 'Spread',
          off: us ? off : tOff, def: us ? tDef : def,
          speed: (id) => speeds[id] ?? 7.7 + (Number(id[1]) % 3) * 0.2,
          craft: (id) => (crafts[id] ?? 0.42) + (id === 'u3' ? g * 0.14 : id === 'u6' ? g * 0.1 : 0),
        });
        plays.push(p);
        t = p.end + 1.5;
        x += p.gain * dir;
        over = p.touchdown || p.result === 'interception';
        if (p.gain >= toGo) down = 1; else if (++down > 4) over = true;
      }
    };
    drive(true, 1, 7); drive(false, -1, 6); drive(true, 1, 7); drive(false, -1, 5); drive(true, 1, 6);
    return { name: `Demo: Foxes v ${opponent}`, opponent, date, plays, duration: t };
  }));
}

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

export function mapDemo(cam: Cam, seed = 5, clickPx = 1.5): Mapping['points'] {
  const r = rng(seed);
  return landmarks(demoField).flatMap(({ field }) => {
    const p = project(cam, field.x, field.y);
    if (!p || p.x < 0.02 || p.x > 0.98 || p.y > 0.98) return [];
    return [{ img: { x: p.x + (gauss(r) * clickPx) / 1920, y: p.y + (gauss(r) * clickPx) / 1080 }, field }];
  }).slice(0, 8);
}

/** What the tracker would see: feet positions a few times a second, with pixel noise. */
export function observe(p: SimPlay, cam: Cam, seed: number, px = 2, hz = 8): { playerId: string; points: TrackPoint[] }[] {
  const r = rng(seed);
  return p.agents.map((a) => {
    const points: TrackPoint[] = [];
    for (let i = 0; i < a.path.length; i += Math.round(50 / hz)) {
      const s = a.path[i], q = project(cam, s.x, s.y);
      if (!q || q.x < 0 || q.x > 1 || q.y > 1) continue;
      points.push({ t: s.t, x: q.x + (gauss(r) * px) / 1920, y: q.y + (gauss(r) * px) / 1080, by: 'ai' });
    }
    return { playerId: a.playerId, points };
  });
}

export function demoProject(): Project {
  const players: Player[] = [
    ...US.map(([name, number, position], i) => ({ id: `u${i}`, name, number, position, side: 'us' as const })),
    ...THEM.map((number, i) => ({ id: `t${i}`, name: `Opponent ${number}`, number, side: 'them' as const })),
  ];
  const plays: Play[] = [];
  const games = demoGames().map((g, gi) => {
    const mappings = DEMO_CAMS.map((c, i) => ({ id: `d${gi}m${i}`, name: i ? 'Camera spot 2' : 'Camera spot 1', points: mapDemo(c, 5 + i + gi) }));
    g.plays.forEach((p, i) => {
      const c = camFor(p);
      plays.push({
        id: `d${gi}p${i}`, gameId: `demo${gi}`, start: p.start, end: p.end, offense: p.offense, dir: p.dir, down: p.down, toGo: p.toGo,
        formation: p.formation, call: p.call, look: p.look, result: p.result, gain: p.gain, touchdown: p.touchdown,
        passerId: p.passerId, targetId: p.targetId, pullerId: p.pullerId, missedPullIds: p.missedPullIds,
        moments: { ...p.moments }, losX: p.losX, mappingId: mappings[c].id, drawings: [], comments: [],
        tracks: observe(p, DEMO_CAMS[c], gi * 100 + i).filter((k) => k.points.length > 4)
          .map((k, n) => ({ id: `d${gi}p${i}t${n}`, side: k.playerId[0] === 'u' ? 'us' as const : 'them' as const, playerId: k.playerId, points: k.points })),
      });
    });
    return { id: `demo${gi}`, name: g.name, date: g.date, opponent: g.opponent, demo: gi, video: { name: 'Demo', duration: g.duration, aspect: ASPECT }, mappings };
  });
  const first = plays.find((p) => p.offense === 'us' && p.result === 'complete');
  first?.comments.push({ id: 'dc1', playerId: first.targetId, t: first.moments.catch!, text: 'Good hands. Turn upfield straight away instead of drifting to the sideline.' });
  return { version: 1, id: 'demo', teamName: 'Demo Foxes', field: demoField, players, games, plays };
}
