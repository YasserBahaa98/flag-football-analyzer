// ByteTrack-style tracking: match confident detections first, then use the
// uncertain ones to keep existing tracks alive. Because we look at only a few
// frames a second, fast players' boxes often do not overlap between looks, so
// matching uses distance (in body heights) and shirt colour instead of overlap.
export type Det = { x: number; y: number; w: number; h: number; score: number; color?: [number, number, number] };
export type RawTrack = { id: number; points: { t: number; x: number; y: number; h: number }[]; color?: [number, number, number] };

type Live = RawTrack & { vx: number; vy: number; h: number; last: number; hits: number };

/** Lowest-cost assignment (Hungarian algorithm). Returns the column for each row, or -1. */
export function assign(cost: number[][], limit: number): number[] {
  const rows = cost.length, cols = rows ? cost[0].length : 0;
  if (!rows || !cols) return new Array(rows).fill(-1);
  const n = Math.max(rows, cols), BIG = 1e6;
  const c = (i: number, j: number) => (i < rows && j < cols && cost[i][j] <= limit ? cost[i][j] : BIG);
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = c(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < min[j]) { min[j] = cur; way[j] = j0; }
        if (min[j] < delta) { delta = min[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array(rows).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j] <= rows && j <= cols && c(p[j] - 1, j - 1) < BIG) out[p[j] - 1] = j - 1;
  return out;
}

export const colorGap = (a?: number[], b?: number[]) =>
  a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 255 : 0;

export class Tracker {
  private live: Live[] = [];
  private done: Live[] = [];
  private next = 1;
  constructor(private aspect = 16 / 9, private high = 0.45, private keep = 1.2) {}

  update(t: number, dets: Det[]) {
    const strong = dets.filter((d) => d.score >= this.high), weak = dets.filter((d) => d.score < this.high);
    let open = this.live;
    open = this.match(t, open, strong, 0.9);
    this.match(t, open, weak.splice(0), 0.6);
    for (const d of strong) if (!this.taken.has(d)) {
      this.live.push({ id: this.next++, points: [this.foot(t, d)], color: d.color, vx: 0, vy: 0, h: d.h, last: t, hits: 1 });
    }
    this.taken.clear();
    this.done.push(...this.live.filter((l) => t - l.last > this.keep));
    this.live = this.live.filter((l) => t - l.last <= this.keep);
  }

  private taken = new Set<Det>();
  private foot = (t: number, d: Det) => ({ t, x: d.x + d.w / 2, y: d.y + d.h, h: d.h });

  private match(t: number, tracks: Live[], dets: Det[], limit: number): Live[] {
    if (!tracks.length || !dets.length) return tracks;
    const cost = tracks.map((l) => {
      const dt = t - l.last, px = l.points[l.points.length - 1];
      const ex = px.x + l.vx * dt, ey = px.y + l.vy * dt;
      return dets.map((d) => {
        const f = this.foot(t, d), size = Math.max(d.h, l.h);
        const dist = Math.hypot((f.x - ex) * this.aspect, f.y - ey) / size;
        return dist / (1 + dt) + Math.abs(Math.log(d.h / l.h)) * 0.4 + colorGap(l.color, d.color) * 0.9;
      });
    });
    const pick = assign(cost, limit);
    return tracks.filter((l, i) => {
      if (pick[i] < 0) return true;
      const d = dets[pick[i]], f = this.foot(t, d), prev = l.points[l.points.length - 1], dt = t - prev.t || 1e-3;
      const k = l.hits < 2 ? 1 : 0.5;
      l.vx += k * ((f.x - prev.x) / dt - l.vx);
      l.vy += k * ((f.y - prev.y) / dt - l.vy);
      l.h = l.h * 0.7 + d.h * 0.3;
      if (l.color && d.color) l.color = l.color.map((c, n) => c * 0.85 + d.color![n] * 0.15) as [number, number, number];
      l.points.push(f); l.last = t; l.hits++;
      this.taken.add(d);
      return false;
    });
  }

  /** Finish: join broken pieces that clearly continue each other, drop blips. */
  finish(minSeconds = 0.8): RawTrack[] {
    const all = [...this.done, ...this.live].sort((a, b) => a.points[0].t - b.points[0].t);
    this.done = []; this.live = [];
    for (let again = true; again;) {
      again = false;
      outer: for (const a of all) for (const b of all) {
        if (a === b) continue;
        const end = a.points[a.points.length - 1], start = b.points[0], dt = start.t - end.t;
        if (dt <= 0 || dt > 2) continue;
        const dist = Math.hypot((end.x + a.vx * dt - start.x) * this.aspect, end.y + a.vy * dt - start.y) / a.h;
        if (dist > 0.7 + dt * 0.5 || colorGap(a.color, b.color) > 0.22 || Math.abs(Math.log(a.h / b.h)) > 0.35) continue;
        a.points.push(...b.points); a.vx = b.vx; a.vy = b.vy; a.h = b.h;
        all.splice(all.indexOf(b), 1);
        again = true;
        break outer;
      }
    }
    return all.filter((l) => l.points[l.points.length - 1].t - l.points[0].t >= minSeconds)
      .map(({ id, points, color }) => ({ id, points, color }));
  }
}

/** Split tracks into two teams by shirt colour. Returns 0 or 1 per track. */
export function twoTeams(colors: ([number, number, number] | undefined)[]): (0 | 1 | undefined)[] {
  const known = colors.filter((c): c is [number, number, number] => !!c);
  if (known.length < 2) return colors.map(() => undefined);
  let a = known[0], b = known[0], far = -1;
  for (const p of known) for (const q of known) { const d = colorGap(p, q); if (d > far) { far = d; a = p; b = q; } }
  for (let i = 0; i < 12; i++) {
    const ga = known.filter((c) => colorGap(c, a) <= colorGap(c, b)), gb = known.filter((c) => colorGap(c, a) > colorGap(c, b));
    if (!gb.length) break;
    const mean = (g: number[][]) => [0, 1, 2].map((k) => g.reduce((s, c) => s + c[k], 0) / g.length) as [number, number, number];
    a = mean(ga); b = mean(gb);
  }
  return colors.map((c) => (c ? (colorGap(c, a) <= colorGap(c, b) ? 0 : 1) : undefined));
}
