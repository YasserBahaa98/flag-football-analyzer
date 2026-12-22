// Goes through a whole game video by itself: finds the plays, then turns each one into players on a field.
import { toGray, type Gray } from '../core/camera';
import { colorGap } from '../core/tracker';
import { uid, type Field, type Game, type Play, type Side } from '../core/types';
import { getEngine, peopleIn, ready } from '../detect/client';
import type { Source } from '../ui/source';
import type { Made, Outcome } from './make';
import type { Seen } from './people';
import { findPlays, type Beat } from './plays';
import type { AutoAsk, AutoReply } from './worker';

export type Step = { stage: 'model' | 'search' | 'play'; done: number; total: number; play?: number; plays?: number; left?: number };
export type Window = { start: number; end: number };
export type Skipped = Window & { why: Extract<Outcome, { why: unknown }>['why'] };
type Color = [number, number, number];

/** Overlapping halves make far-away players twice as big to the AI. The same person seen in both is kept once. */
async function people(s: Source, ctx: OffscreenCanvasRenderingContext2D, signal: AbortSignal): Promise<Seen[]> {
  // An upright phone video is tall, so there the halves go one above the other.
  const wide = s.aspect >= 1, halves = wide ? [{ x: 0, y: 0, w: 0.56, h: 1 }, { x: 0.44, y: 0, w: 0.56, h: 1 }] : [{ x: 0, y: 0, w: 1, h: 0.56 }, { x: 0, y: 0.44, w: 1, h: 0.56 }], all: Seen[] = [];
  for (const c of halves) for (const d of await peopleIn(s, c, ctx, signal)) all.push(d);
  return onePerPerson(all);
}
export function onePerPerson(all: Seen[]): Seen[] {
  const keep: Seen[] = []; for (const a of [...all].sort((p, q) => q.score - p.score)) if (!keep.some((b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 && (w * h) / Math.min(a.w * a.h, b.w * b.h) > 0.7; })) keep.push(a);
  return keep;
}

/** Adds room before the snap and after the pull. The lead-in may overlap the stretch before: without people standing still first, a snap cannot be recognised. */
export function pad(found: Window[], duration: number): Window[] {
  return found.map((p, i) => ({ start: Math.max(0, p.start - 3), end: Math.min(duration, p.end + 1.5, found[i + 1]?.start ?? duration) })).filter((p) => p.end - p.start >= 3);
}

export function toPlay(m: Made, game: Game): Play {
  // Shirts seen before in this game say which side is which; otherwise the first team seen is taken as ours until told.
  const c = m.colors, s = game.shirts; let ours = true;
  if (c && s?.us && s.them) ours = colorGap(c.offence, s.us) + colorGap(c.defence, s.them) <= colorGap(c.offence, s.them) + colorGap(c.defence, s.us);
  const offense: Side = ours ? 'us' : 'them', other: Side = ours ? 'them' : 'us', tracks = m.tracks.map((k) => ({ id: uid(), side: k.offence ? offense : other, color: k.color, points: k.points, passer: k.passer }));
  return {
    id: uid(), gameId: game.id, start: m.start, end: m.end, offense, dir: m.dir, moments: { snap: m.snap }, losX: m.view.at.x, view: m.view, auto: { doubts: m.doubts },
    passerId: tracks.find((k) => k.passer)?.id, tracks: tracks.map(({ passer, ...k }) => k), drawings: [], comments: [],
  };
}

export class AutoRun {
  private stop = new AbortController(); private w: Worker | null = null;
  constructor(private o: { source: Source; field: Field; size: number; onStep: (s: Step) => void; onPlay: (m: Made) => Promise<void> }) {}
  cancel() { this.stop.abort(); this.w?.terminate(); this.w = null; }
  private ask(m: AutoAsk, move: Transferable[] = []): Promise<AutoReply> {
    this.w ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); const w = this.w, { signal } = this.stop;
    return new Promise((ok, no) => {
      const quit = () => no(new DOMException('Stopped', 'AbortError')); if (signal.aborted) return quit(); signal.addEventListener('abort', quit, { once: true }); const end = () => signal.removeEventListener('abort', quit);
      w.onerror = (e) => { end(); no(new Error(e.message || 'The video could not be worked through in this browser')); };
      w.onmessage = ({ data }: MessageEvent<AutoReply>) => { end(); if (data.type === 'error') no(new Error(data.message)); else ok(data); }; w.postMessage(m, move);
    });
  }
  private canvas = (w: number, h: number) => { const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; return c; };

  /** Works through the video. With `only`, it skips the search and does just that stretch. */
  async run(only?: Window): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, { signal } = this.stop, back = s.time; s.pause();
    try {
      onStep({ stage: 'model', done: 0, total: 0 }); await ready(signal, (p) => onStep({ stage: 'model', done: p.done, total: p.total }));
      const ai = this.canvas(512, 512), size = (h: number): [number, number] => [Math.round((h * s.aspect) / 2) * 2, h], [sw, sh] = size(270), [bw, bh] = size(540), small = this.canvas(sw, sh), big = this.canvas(bw, bh);
      const gray = (c: OffscreenCanvasRenderingContext2D, w: number, h: number): Gray => { c.drawImage(s.frame(), 0, 0, w, h); return toGray(c.getImageData(0, 0, w, h).data, w, h); };
      let windows: Window[];
      if (only) windows = [only];
      else {
        // A quick look twice a second (once on slow computers) to see when many people run at the same moment.
        const beats: Beat[] = []; let began = performance.now(), step = 0.5; const dt = 0.12, first = 6; let looks = 0;
        for (let t = 0; t + dt < s.duration; t += step) {
          await s.seek(t); const a = gray(big, bw, bh), who = await people(s, ai, signal); await s.seek(t + dt); const b = gray(big, bw, bh), r = await this.ask({ type: 'beat', t, dt, a, b, people: who }, [a.d.buffer, b.d.buffer]);
          if (r.type === 'beat') beats.push(r.beat); looks++;
          if (looks === first && t < 5 && (performance.now() - began) / first > 700 && s.duration > 240) { step = 1; beats.length = 0; t = -step; began = performance.now(); looks = 0; continue; }
          onStep({ stage: 'search', done: t, total: s.duration, left: ((performance.now() - began) / looks) * ((s.duration - t) / step) / 1000 });
        }
        windows = pad(findPlays(beats), s.duration);
        if (import.meta.env.VITE_TRACE) console.log('trace', beats.map((b) => `${b.t}:${b.run.toFixed(1)}/${b.people}`).join(' '));
      }
      const hz = getEngine()?.engine === 'gpu' ? 12 : 8, total = windows.reduce((a, p) => a + Math.ceil((p.end - p.start) * hz), 0), began = performance.now(); let done = 0, made = 0; const skipped: Skipped[] = [];
      for (const [k, p] of windows.entries()) {
        await this.ask({ type: 'begin', aspect: s.aspect }); const n = Math.ceil((p.end - p.start) * hz);
        for (let i = 0; i < n; i++) {
          const t = p.start + i / hz; await s.seek(t); const g = gray(small, sw, sh), l = i % 3 ? undefined : gray(big, bw, bh), who = await people(s, ai, signal);
          await this.ask({ type: 'frame', t, small: g, big: l, people: who }, l ? [g.d.buffer, l.d.buffer] : [g.d.buffer]); done++;
          onStep({ stage: 'play', done, total, play: k + 1, plays: windows.length, left: ((performance.now() - began) / done) * (total - done) / 1000 });
        }
        const r = await this.ask({ type: 'finish', size: this.o.size, field: this.o.field, trust: !!only });
        if (r.type === 'made' && 'made' in r.out) { made++; await this.o.onPlay(r.out.made); } else if (r.type === 'made' && 'why' in r.out) skipped.push({ ...p, why: r.out.why });
        if (import.meta.env.VITE_TRACE) console.log('trace', JSON.stringify(p), JSON.stringify(r.type === 'made' ? ('why' in r.out ? r.out : { snap: r.out.made.snap, n: r.out.made.tracks.length, doubts: r.out.made.doubts, height: r.out.made.view.height }) : r));
      }
      return { made, skipped };
    } finally { this.w?.terminate(); this.w = null; await s.seek(back).catch(() => undefined); }
  }
}
export type { Color };
