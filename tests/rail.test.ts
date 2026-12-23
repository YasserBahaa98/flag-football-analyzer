import { expect, it } from 'vitest';
import { playInfo } from '../src/core/analyze';
import { standIn } from '../src/core/unseen';
import { demoProject } from '../src/demo/demo';
import { rail } from '../src/ui/rail';

/** The sharpest change of speed between two screen pictures, in yards per second. */
const jolt = (f: (t: number) => number, a: number, b: number) => { let m = 0; const h = 1 / 60; for (let t = a + 2 * h; t < b; t += h) m = Math.max(m, Math.abs(f(t) - 2 * f(t - h) + f(t - 2 * h)) / h); return m; };
it('the sideline camera glides, also when the outermost player is lost for a while', () => {
  const proj = demoProject(), info = playInfo(proj, proj.plays[0]), { play } = info, far = info.players.reduce((a, b) => (Math.max(...a.path.map((q) => q.x)) > Math.max(...b.path.map((q) => q.x)) ? a : b)), mid = (play.start + play.end) / 2;
  const lost = { ...info, players: info.players.map((p) => (p === far ? { ...p, path: p.path.filter((q) => q.t < mid - 1.2 || q.t > mid + 1.2) } : p)) };
  for (const q of [info, lost]) {
    const r = rail(q, q.players.map((p) => standIn(p.path, play.start, play.end, proj.field)), proj.field);
    for (const k of ['x', 'y', 'lo', 'hi'] as const) expect(jolt((t) => r(t)[k], play.start, play.end), k).toBeLessThan(1.2);
    const t = play.moments.snap!; for (const p of q.players) { const x = p.path.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).x; expect(x).toBeGreaterThan(r(t).lo - 3); expect(x).toBeLessThan(r(t).hi + 3); }
  }
});
