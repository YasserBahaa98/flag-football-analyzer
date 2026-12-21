import type { Field, Mapping, Pt } from './types';

export type H = number[]; // 3x3, row major

/** Solve a small linear system by Gaussian elimination. Returns null if singular. */
export function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

function normaliser(pts: Pt[]) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const d = pts.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / pts.length || 1;
  const k = Math.SQRT2 / d;
  return { k, cx, cy, to: (p: Pt) => ({ x: (p.x - cx) * k, y: (p.y - cy) * k }) };
}

const mul = (a: H, b: H): H => {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
};

/** Least-squares homography taking `from` points to `to` points. Needs 4 or more. */
export function fitHomography(from: Pt[], to: Pt[]): H | null {
  if (from.length < 4) return null;
  const nf = normaliser(from), nt = normaliser(to);
  const rows: number[][] = [], rhs: number[] = [];
  from.forEach((p, i) => {
    const a = nf.to(p), b = nt.to(to[i]);
    rows.push([a.x, a.y, 1, 0, 0, 0, -b.x * a.x, -b.x * a.y]); rhs.push(b.x);
    rows.push([0, 0, 0, a.x, a.y, 1, -b.y * a.x, -b.y * a.y]); rhs.push(b.y);
  });
  const ata = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => rows.reduce((s, row) => s + row[r] * row[c], 0)));
  const atb = Array.from({ length: 8 }, (_, r) => rows.reduce((s, row, i) => s + row[r] * rhs[i], 0));
  const h = solve(ata, atb);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  const pre: H = [nf.k, 0, -nf.k * nf.cx, 0, nf.k, -nf.k * nf.cy, 0, 0, 1];
  const post: H = [1 / nt.k, 0, nt.cx, 0, 1 / nt.k, nt.cy, 0, 0, 1];
  return mul(post, mul([...h, 1], pre));
}

export function apply(h: H, p: Pt): Pt {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

const area = (a: Pt, b: Pt, c: Pt) => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;

/** Four points only work if no three of some set of four are in a line. */
export function wellSpread(pts: Pt[]): boolean {
  const n = pts.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    const q = [pts[a], pts[b], pts[c], pts[d]];
    if (Math.min(area(q[0], q[1], q[2]), area(q[0], q[1], q[3]), area(q[0], q[2], q[3]), area(q[1], q[2], q[3])) > 4) return true;
  }
  return false;
}

export type FieldMap = {
  toField: (p: Pt) => Pt;
  toImage: (p: Pt) => Pt;
  /** Typical error in yards found by leaving each point out in turn; needs 5 or more points. */
  checkError: number | null;
};

const cache = new WeakMap<Mapping, { key: string; map: FieldMap | null }>();

export function fieldMap(m: Mapping | undefined): FieldMap | null {
  if (!m) return null;
  const key = JSON.stringify(m.points);
  const hit = cache.get(m);
  if (hit?.key === key) return hit.map;
  const map = build(m);
  cache.set(m, { key, map });
  return map;
}

function build(m: Mapping): FieldMap | null {
  const img = m.points.map((p) => p.img), fld = m.points.map((p) => p.field);
  if (img.length < 4 || !wellSpread(fld)) return null;
  const f = fitHomography(img, fld), b = fitHomography(fld, img);
  if (!f || !b) return null;
  let checkError: number | null = null;
  if (img.length >= 5) {
    const errs: number[] = [];
    img.forEach((_, i) => {
      const keep = (_v: unknown, k: number) => k !== i;
      if (!wellSpread(fld.filter(keep))) return;
      const h = fitHomography(img.filter(keep), fld.filter(keep));
      if (!h) return;
      const q = apply(h, img[i]);
      errs.push(Math.hypot(q.x - fld[i].x, q.y - fld[i].y));
    });
    errs.sort((x, y) => x - y);
    if (errs.length) checkError = errs[Math.floor(errs.length / 2)];
  }
  return { toField: (p) => apply(f, p), toImage: (p) => apply(b, p), checkError };
}

export const onField = (p: Pt, f: Field, margin = 1.5) =>
  p.x >= -margin && p.y >= -margin && p.x <= f.length + margin && p.y <= f.width + margin;

/** Named spots people can find on a real field, used when mapping. */
export function landmarks(f: Field): { label: string; field: Pt }[] {
  const xs: [number, string][] = [
    [0, 'left end line'], [f.endzone, 'left goal line'], [f.endzone + 5, 'left no-run line'],
    [f.length / 2, 'midfield'], [f.length - f.endzone - 5, 'right no-run line'],
    [f.length - f.endzone, 'right goal line'], [f.length, 'right end line'],
  ];
  return xs.flatMap(([x, name]) => [
    { label: `Near sideline, ${name}`, field: { x, y: 0 } },
    { label: `Far sideline, ${name}`, field: { x, y: f.width } },
  ]);
}
