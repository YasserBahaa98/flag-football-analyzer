// Goes through a whole game video by itself: finds the plays, then turns each one into players on a field.
import { colorGap } from '../core/tracker';
import { uid, type Field, type Game, type Play, type Side } from '../core/types';
import { getEngine, lookAt, place, ready, type Crop } from '../detect/client';
import type { VideoSource } from '../ui/source';
import type { Made, Outcome } from './make';
import type { Seen } from './people';
import { newLog, type RunLog, type Work } from './log';
import { findPlays, type Beat } from './plays';
import { jumpReader, openReader, type Frame, type Reader, type Shape, type Want } from './reader';
import type { AutoAsk, AutoReply } from './worker';

export type Step = { stage: 'model' | 'search' | 'play'; done: number; total: number; play?: number; plays?: number; left?: number };
export type Window = { start: number; end: number };
export type Skipped = Window & { why: Extract<Outcome, { why: unknown }>['why'] };
type Color = [number, number, number];

/** Overlapping halves make far-away players twice as big to the AI. An upright phone video is tall, so there the halves go one above the other. */
const halves = (aspect: number): Crop[] => (aspect >= 1 ? [{ x: 0, y: 0, w: 0.56, h: 1 }, { x: 0.44, y: 0, w: 0.56, h: 1 }] : [{ x: 0, y: 0, w: 1, h: 0.56 }, { x: 0, y: 0.44, w: 1, h: 0.56 }]);
/** The same person seen in both halves is kept once. */
export function onePerPerson(all: Seen[]): Seen[] {
  const keep: Seen[] = []; for (const a of [...all].sort((p, q) => q.score - p.score)) if (!keep.some((b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 && (w * h) / Math.min(a.w * a.h, b.w * b.h) > 0.7; })) keep.push(a);
  return keep;
}

/** Adds room before the snap and after the pull. The lead-in may overlap the stretch before: without people standing still first, a snap cannot be recognised. It never reaches into another shot. */
export function pad(found: (Window & { from?: number; to?: number })[], duration: number): Window[] {
  return found.map((p, i) => ({ start: Math.max(0, p.from ?? 0, p.start - 3), end: Math.min(duration, p.to ?? duration, p.end + 1.5, found[i + 1]?.start ?? duration) })).filter((p) => p.end - p.start >= 3);
}

/** Running that picks up again in the middle of a play can look like a new snap. A real one only comes after the play before is over. */
export const samePlay = (a: Pick<Made, 'snap' | 'end' | 'doubts'>, b: Pick<Made, 'snap'>) => !a.doubts.includes('snap') && b.snap > a.snap && b.snap < a.end - 0.7;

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

/** How many pictures may be on their way through the AI and the maths at once. */
const BUSY = 4;
export class AutoRun {
  readonly log: RunLog;
  private stop = new AbortController(); private w: Worker | null = null; private waits: { ok: (r: AutoReply) => void; no: (e: Error) => void }[] = []; private reader: Reader | null = null; private crops: Crop[];
  /** People already found, by moment. The search and the detailed pass often need the very same picture. */
  private known = new Map<number, Promise<Seen[]>>();
  constructor(private o: { source: VideoSource; field: Field; size: number; onStep: (s: Step) => void; onPlay: (m: Made) => Promise<void> }) { const s = o.source; this.crops = halves(s.aspect); this.log = newLog(s.size(), s.duration); }
  cancel() { this.stop.abort(); this.shut(new DOMException('Stopped', 'AbortError')); }
  private shut(e: Error) { this.w?.terminate(); this.w = null; this.reader?.close(); this.reader = null; const l = this.waits; this.waits = []; l.forEach((q) => q.no(e)); }
  /** Questions are answered in the order they were asked, so several can wait at once. */
  private ask(m: AutoAsk, move: Transferable[] = []): Promise<AutoReply> {
    if (this.stop.signal.aborted) return Promise.reject(new DOMException('Stopped', 'AbortError'));
    if (!this.w) {
      const w = this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onerror = (e) => this.shut(new Error(e.message || 'The video could not be worked through in this browser'));
      w.onmessage = ({ data }: MessageEvent<AutoReply>) => { const q = this.waits.shift(); if (data.type === 'error') q?.no(new Error(data.message)); else q?.ok(data); };
    }
    return new Promise((ok, no) => { this.waits.push({ ok, no }); this.w!.postMessage(m, move); });
  }
  /** Reads pictures in order. If the quick way breaks off, it carries on by jumping from the same picture. */
  private async *pictures(wants: Want[], shape: Shape): AsyncGenerator<Frame> {
    let i = 0; const { signal } = this.stop;
    try { for await (const f of this.reader!.read(wants)) { i++; yield f; } }
    catch (e) { if (signal.aborted || this.reader?.how.startsWith('jumping')) throw e; this.reader?.close(); this.reader = jumpReader(this.o.source, shape, signal, `jumping (broke off: ${(e as Error).message})`); this.log.reader = this.reader.how; }
    if (i < wants.length) for await (const f of this.reader!.read(wants.slice(i))) yield f;
  }
  private people(f: Frame, w: Work): Promise<Seen[]> {
    const have = this.known.get(f.t); if (have) return have;
    const p = lookAt(f.ai!, this.stop.signal).then((r) => { w.ai += r.ms; w.looks += r.people.length; return onePerPerson(r.people.flatMap((q, i) => place(this.crops[i], q))); }); p.catch(() => undefined); this.known.set(f.t, p); return p;
  }
  private took(f: Frame, w: Work) { w.pictures++; w.wait += f.wait; w.draw += f.draw; }

  /** Works through the video. With `only`, it skips the search and does just that stretch. */
  async run(only?: Window): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, { signal } = this.stop, { log } = this; s.pause();
    try {
      onStep({ stage: 'model', done: 0, total: 0 }); await ready(signal, (p) => onStep({ stage: 'model', done: p.done, total: p.total })); log.engine = getEngine(); log.ready = performance.now() - log.began;
      const size = (h: number): [number, number] => [Math.round((h * s.aspect) / 2) * 2, h], shape: Shape = { small: size(270), big: size(540), ai: 512, crops: this.crops };
      this.reader = await openReader(s, shape, signal); log.reader = this.reader.how;
      const windows = only ? [only] : pad(findPlays(await this.search(shape)), s.duration); log.windows = windows;
      const out = await this.build(windows, shape, !!only); log.total = performance.now() - log.began; return out;
    } finally { this.shut(new DOMException('Stopped', 'AbortError')); if (import.meta.env.VITE_TRACE) console.log('trace', JSON.stringify(log)); }
  }

  /** A quick look twice a second (once on slow computers) to see when many people run at the same moment. */
  private async search(shape: Shape): Promise<Beat[]> {
    const { source: s, onStep } = this.o, w = this.log.search, dt = 0.12, first = 6;
    for (let step = 0.5; ; step = 1) {
      const wants: Want[] = [], beats: Beat[] = [], busy: Promise<void>[] = [], began = performance.now(); let last: Promise<unknown> = Promise.resolve(), looks = 0, slow = false;
      this.known.clear(); for (let t = 0; t + dt < s.duration; t += step) wants.push({ t, big: true, ai: true }, { t: t + dt, big: true });
      let a: Frame | null = null;
      for await (const f of this.pictures(wants, shape)) {
        this.took(f, w); if (!a) { a = f; continue; }
        const { t } = a, A = a.big!, B = f.big!, seen = this.people(a, w), before = last; a = null;
        const job = (async () => { const who = await seen; await before; const r = await this.ask({ type: 'beat', t, dt, a: A, b: B, people: who }, [A.d.buffer, B.d.buffer]); if (r.type !== 'beat') return; beats.push(r.beat); w.maths += r.ms; looks++; onStep({ stage: 'search', done: t, total: s.duration, left: ((performance.now() - began) / looks) * ((s.duration - t) / step) / 1000 }); })();
        job.catch(() => undefined); last = job; busy.push(job); if (busy.length >= BUSY) await busy.shift();
        if (step < 1 && looks < first + BUSY && looks >= first && s.duration > 240 && (performance.now() - began) / looks > 700) { slow = true; break; }
      }
      await Promise.all(busy); w.time += performance.now() - began; if (slow) continue;
      this.log.step = step; this.log.beats = beats.map((b) => [+b.t.toFixed(2), Number.isFinite(b.run) ? +b.run.toFixed(1) : null, b.people, b.cut ? 1 : 0]); return beats;
    }
  }

  /** Follows everyone through each stretch. The next stretch is already on its way while the last one is being worked out. */
  private async build(windows: Window[], shape: Shape, trust: boolean): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, w = this.log.build, hz = getEngine()?.engine === 'gpu' ? 12 : 8, plan = windows.flatMap((p, k) => Array.from({ length: Math.ceil((p.end - p.start) * hz) }, (_, i) => ({ k, i, t: p.start + i / hz }))), began = performance.now(), busy: Promise<void>[] = [], skipped: Skipped[] = [];
    const first = new Map<number, number>(); plan.forEach((q, n) => { if (!first.has(q.t)) first.set(q.t, n); }); let last: Promise<unknown> = Promise.resolve(), n = 0, done = 0, made = 0, prior: Made | null = null; this.log.hz = hz;
    for await (const f of this.pictures(plan.map(({ t, i }, n) => ({ t, small: true, big: i % 3 === 0, ai: !this.known.has(t) && first.get(t) === n })), shape)) {
      const q = plan[n++], end = plan[n]?.k !== q.k, seen = this.people(f, w), before = last; this.took(f, w);
      const job = (async () => {
        const who = await seen; await before; if (q.i === 0) await this.ask({ type: 'begin', aspect: s.aspect });
        const r = await this.ask({ type: 'frame', t: q.t, small: f.small!, big: f.big, people: who }, f.big ? [f.small!.d.buffer, f.big.d.buffer] : [f.small!.d.buffer]); if ('ms' in r) w.maths += r.ms; done++;
        onStep({ stage: 'play', done, total: plan.length, play: q.k + 1, plays: windows.length, left: ((performance.now() - began) / done) * (plan.length - done) / 1000 }); if (!end) return;
        const e = await this.ask({ type: 'finish', size: this.o.size, field: this.o.field, trust }), p = windows[q.k]; if (e.type !== 'made') return; w.maths += e.ms;
        if ('made' in e.out && prior && samePlay(prior, e.out.made)) this.log.results.push({ ...p, snap: e.out.made.snap, why: 'same play' });
        else if ('made' in e.out) { const m = prior = e.out.made; made++; this.log.results.push({ ...p, snap: m.snap, players: m.tracks.length, doubts: m.doubts }); await this.o.onPlay(m); } else { skipped.push({ ...p, why: e.out.why }); this.log.results.push({ ...p, why: e.out.why }); }
      })();
      job.catch(() => undefined); last = job; busy.push(job); if (busy.length >= BUSY) await busy.shift();
    }
    await Promise.all(busy); w.time = performance.now() - began; return { made, skipped };
  }
}
export type { Color };
