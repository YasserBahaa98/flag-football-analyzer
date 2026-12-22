import { describe, expect, it } from 'vitest';
import { fieldMap, wellSpread } from '../src/core/homography';
import { nameRoute } from '../src/core/routes';
import { assign, Tracker, twoTeams, type Det } from '../src/core/tracker';
import { cameraShift, MOVED, type Gray } from '../src/core/camera';
import { smooth } from '../src/core/motion';
import { demoGames, demoField, DEMO_CAMS, camFor } from '../src/demo/demo';
import { project } from '../src/demo/camera';
import { rng } from '../src/demo/sim';

describe('field mapping', () => {
  it('rejects points that lie in a line', () => {
    expect(wellSpread([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 25 }])).toBe(false);
    expect(fieldMap({ id: 'a', name: '', points: [0, 10, 20, 30].map((x) => ({ img: { x: x / 40, y: 0.5 }, field: { x, y: 0 } })) })).toBeNull();
  });
  it('flags a wrongly placed point', () => {
    const cam = DEMO_CAMS[0], f = [[10, 0], [35, 0], [10, 25], [35, 25], [15, 0], [15, 25]];
    const pts = f.map(([x, y]) => { const q = project(cam, x, y)!; return { img: { x: q.x, y: q.y }, field: { x, y } }; });
    expect(fieldMap({ id: 'a', name: '', points: pts })!.checkError!).toBeLessThan(0.01);
    const bad = pts.map((p, i) => (i === 4 ? { ...p, field: { x: 20, y: 0 } } : p));
    expect(fieldMap({ id: 'b', name: '', points: bad })!.checkError!).toBeGreaterThan(1);
  });
});

describe('route names', () => {
  it('names the routes players actually ran in the synthetic plays', () => {
    let ok = 0, n = 0; const wrong: Record<string, number> = {};
    for (const g of demoGames()) for (const p of g.plays) for (const a of p.agents) {
      if (!a.route) continue;
      const stop = p.agents.length && (p.moments.catch ?? (p.moments.throw ? p.moments.throw + 0.8 : p.end));
      const path = a.path.filter((s) => s.t >= p.moments.snap && s.t <= stop!);
      const lat0 = (path[0].y - demoField.width / 2) * p.dir, inward = Math.abs(lat0) < 1 ? 1 : lat0 > 0 ? -1 : 1;
      const got = nameRoute(path.map((s) => ({ depth: (s.x - path[0].x) * p.dir, inside: ((s.y - demoField.width / 2) * p.dir - lat0) * inward })));
      n++; if (got.route === a.route) ok++; else wrong[`${a.route}->${got.route}`] = (wrong[`${a.route}->${got.route}`] ?? 0) + 1;
    }
    console.log(`route names: ${ok}/${n} correct; mistakes`, wrong);
    expect(ok / n).toBeGreaterThan(0.8);
  });
});

describe('tracking', () => {
  it('assigns the cheapest pairs', () => {
    expect(assign([[1, 2], [1, 9]], 10)).toEqual([1, 0]);
    expect(assign([[5], [1], [3]], 2)).toEqual([-1, 0, -1]);
  });
  it('separates shirts', () => {
    expect(new Set(twoTeams([[220, 220, 220], [30, 30, 40], [210, 215, 220], [40, 35, 30]])).size).toBe(2);
  });
  it('follows synthetic players through crossings, missed detections and false alarms', () => {
    let players = 0, kept = 0, swaps = 0, pieces = 0;
    demoGames().slice(0, 2).forEach((g, gi) => g.plays.forEach((p, i) => {
      const r = rng(gi * 50 + i), cam = DEMO_CAMS[camFor(p)], tr = new Tracker();
      for (let k = 0; k < p.agents[0].path.length; k += 6) {
        const dets: Det[] = [];
        p.agents.forEach((a) => {
          const s = a.path[k], q = project(cam, s.x, s.y); if (!q || q.x < 0 || q.x > 1 || q.y > 1 || r() < 0.08) return;
          const h = q.scale * 1.95, w = h * 0.25, base = a.side === 'us' ? 210 : 50, c = () => base + (r() - 0.5) * 40;
          dets.push({ x: q.x - w / 2 + (r() - 0.5) * 0.002, y: q.y - h + (r() - 0.5) * 0.004, w, h, score: 0.3 + r() * 0.6, color: [c(), c(), c()] });
        });
        if (r() < 0.1) dets.push({ x: r(), y: 0.5, w: 0.02, h: 0.1, score: 0.5, color: [120, 120, 120] });
        tr.update(p.agents[0].path[k].t, dets);
      }
      const tracks = tr.finish(); pieces += tracks.length;
      const owner = (q: { t: number; x: number; y: number }) => p.agents.reduce((b, a) => {
        const s = a.path[Math.min(a.path.length - 1, Math.round((q.t - a.path[0].t) / 0.02))], z = project(cam, s.x, s.y); const d = z ? Math.hypot(z.x - q.x, z.y - q.y) : 9;
        return d < b.d ? { d, id: a.playerId } : b; }, { d: 9, id: '' }).id;
      const best = new Map<string, number>();
      for (const t of tracks) {
        const count: Record<string, number> = {}; t.points.forEach((q) => { const o = owner(q); count[o] = (count[o] ?? 0) + 1; });
        const [id, top] = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
        if (top / t.points.length < 0.85) swaps++;
        best.set(id, Math.max(best.get(id) ?? 0, top));
      }
      p.agents.forEach((a) => { players++; if ((best.get(a.playerId) ?? 0) * 6 > a.path.length * 0.6) kept++; });
    }));
    console.log(`tracking: ${kept}/${players} players followed for most of the play in one track, ${swaps} tracks mixed players, ${pieces} tracks in all`);
    expect(kept / players).toBeGreaterThan(0.85);
  });
});

describe('camera check', () => {
  const r = rng(3), big = Array.from({ length: 300 * 200 }, () => 0);
  for (let i = 0; i < 260; i++) { const x = (r() * 280) | 0, y = (r() * 180) | 0, v = r() * 255; for (let a = 0; a < 18; a++) for (let b = 0; b < 18; b++) big[(y + a) * 300 + x + b] = v; }
  const view = (ox: number, oy: number): Gray => { const d = new Uint8Array(240 * 135); for (let y = 0; y < 135; y++) for (let x = 0; x < 240; x++) d[y * 240 + x] = big[(y + oy) * 300 + x + ox]; return { w: 240, h: 135, d }; };
  it('ignores a still camera and reports a moved one', () => {
    expect(cameraShift(view(20, 20), view(20, 20)).shift).toBeLessThan(MOVED);
    expect(cameraShift(view(20, 20), view(25, 20)).shift).toBeCloseTo(5 / 240, 3);
  });
});

describe('speed at the ends of a path', () => {
  it('does not turn a shaky first or last moment into a sprint', () => {
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5; let worst = 0;
    for (let n = 0; n < 40; n++) { const l = smooth(Array.from({ length: 24 }, (_, i) => ({ t: i / 8, x: (5 * i) / 8 + 0.5 * r(), y: 0.5 * r() }))); worst = Math.max(worst, Math.abs(l[0].speed - 5), Math.abs(l[l.length - 1].speed - 5)); }
    expect(worst).toBeLessThan(3);
  });
});
