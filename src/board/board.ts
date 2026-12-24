// What the score board in the picture says: the score, the clock and the down.
import type { Board } from '../core/types';

/** Something written in the picture. The place is its middle, as a share of the picture. */
export type Word = { s: string; x: number; y: number; h: number };

/** Reads the line with the clock in it. Without a clock there is no board. */
export function readBoard(words: Word[]): Board {
  const timer = words.find((w) => /\d?\d:\d\d/.test(w.s)); if (!timer) return {};
  let s = words.filter((w) => Math.abs(w.y - timer.y) < 0.6 * Math.max(w.h, timer.h)).sort((a, b) => a.x - b.x).map((w) => w.s).join(' ').replace(/\b[lI]st\b/g, '1st').replace(/\bO\b/g, '0');
  const o: Board = {}, take = (r: RegExp) => { const m = s.match(r); if (m) s = `${s.slice(0, m.index)} , ${s.slice(m.index! + m[0].length)}`; return m; };
  const d = take(/([1-4])\s*(?:st|nd|rd|th)\W*(?:down|&)/i); if (d) o.down = +d[1]; else take(/down/i);
  // "ESP 71st 09:52" is a score of 7 in the first half: the one digit before the clock belongs to the clock.
  const c = take(/(?:([1-4])\s*(?:st|nd|rd|th|H|Q)\W*)?(\d?\d):([0-5]\d)/i); if (c) { o.clock = +c[2] * 60 + +c[3]; if (c[1]) o.half = +c[1]; }
  // A digit right behind the name is the score run together with it ("ESP19"), unless a number of its own follows ("USA2 8").
  const own = [...s.matchAll(/([A-Z]{2,}\d{0,2})\W+(\d{1,2})(?!\d)/g)], l = own.length === 2 ? own : [...s.matchAll(/([A-Z]{2,})\W*(\d{1,2})(?!\d)/g)]; if (l.length === 2) o.score = [+l[0][2], +l[1][2]];
  return o;
}
const most = <T,>(v: (T | undefined)[]): T | undefined => { const n = new Map<string, { v: T; n: number }>(); for (const q of v) if (q !== undefined) { const k = JSON.stringify(q), e = n.get(k); if (e) e.n++; else n.set(k, { v: q, n: 1 }); } return [...n.values()].sort((a, b) => b.n - a.n)[0]?.v; };
/** What most looks at one play say. The clock is the one of the first look. Undefined when there was no board. */
export function agree(l: Board[]): Board | undefined {
  const o: Board = { score: most(l.map((q) => q.score)), clock: l.find((q) => q.clock !== undefined)?.clock, half: most(l.map((q) => q.half)), down: most(l.map((q) => q.down)) };
  return o.score || o.clock !== undefined ? o : undefined;
}
