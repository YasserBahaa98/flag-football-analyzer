// Goes through a whole game video by itself: finds the plays, then turns each one into players on a field.
import type { Gray } from '../core/camera';
import { colorGap } from '../core/tracker';
import { uid, type Field, type Game, type Play, type Saw, type Side } from '../core/types';
import { care, failures, mayUseCard } from '../core/care';
import { getEngine, hold, lookAt, place, ready, type Crop } from '../detect/client';
import type { VideoSource } from '../ui/source';
import { BallEye, ballSize } from '../ball/client';
import type { Made, Outcome } from './make';
import type { Seen } from './people';
import { Crew, crewSize, type Helper } from './crew';
import { newLog, type RunLog, type Work } from './log';
import { findPlays, type Beat } from './plays';
import { jumpReader, openReader, type Frame, type Reader, type Shape, type Want } from './reader';

export type Step = { stage: 'model' | 'search' | 'play' | 'board'; done: number; total: number; play?: number; plays?: number; left?: number };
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
  return found.map((p, i) => ({ start: Math.max(0, p.from ?? 0, p.start - 3), end: Math.min(duration, p.end + 1.5, p.to ?? found[i + 1]?.start ?? duration) })).filter((p) => p.end - p.start >= 3);
}

/** Running that picks up again in the middle of a play can look like a new snap. A real one only comes after the play before is over. */
export const samePlay = (a: Pick<Made, 'snap' | 'end' | 'doubts'>, b: Pick<Made, 'snap'>) => !a.doubts.includes('snap') && b.snap > a.snap && b.snap < a.end - 0.7;

export function toPlay(m: Made, game: Game): Play {
  // Shirts seen before in this game say which side is which; otherwise the first team seen is taken as ours until told.
  const c = m.colors, s = game.shirts; let ours = true;
  if (c && s?.us && s.them) ours = colorGap(c.offence, s.us) + colorGap(c.defence, s.them) <= colorGap(c.offence, s.them) + colorGap(c.defence, s.us);
  const offense: Side = ours ? 'us' : 'them', other: Side = ours ? 'them' : 'us', tracks = m.tracks.map((k) => ({ id: uid(), side: k.offence ? offense : other, color: k.color, points: k.points, passer: k.passer, target: k.target, puller: k.puller, taker: k.taker })), saw: Saw | undefined = m.ball && { snap: m.snap, throw: m.ball.throw, catch: m.ball.catch, targetId: tracks.find((k) => k.target)?.id, result: m.ball.result, ...(m.ball.result === 'interception' && { takerId: tracks.find((k) => k.taker)?.id }), ...(m.ball.dead && { dead: true }), ...(m.ball.pull && { pull: m.ball.pull.t, pullerId: tracks.find((k) => k.puller)?.id }) };
  return {
    id: uid(), gameId: game.id, start: m.start, end: m.end, offense, dir: m.dir, moments: { snap: m.snap, ...(saw?.throw !== undefined && { throw: saw.throw }), ...(saw?.catch !== undefined && { catch: saw.catch }) }, ...(saw?.targetId && { targetId: saw.targetId }), ...(saw?.result && { result: saw.result }), losX: m.view.at.x, view: m.view, auto: { doubts: m.doubts, ball: 1, ...(saw && { saw }) },
    passerId: tracks.find((k) => k.passer)?.id, tracks: tracks.map(({ passer, target, puller, taker, ...k }) => k), drawings: [], comments: [],
  };
}

/** Without a graphics card the search for the ball may take this long, in milliseconds. */
const LONGEST = 25 * 60000;
/** Two lists as one, by time. The last one of `a` always comes last, because it closes the stretch. */
export function inOrder<T extends { t: number }>(a: T[], b: T[]): T[] { const last = a[a.length - 1]; return [...a.slice(0, -1), ...b.filter((q) => q.t < last.t)].sort((p, q) => p.t - q.t).concat(last); }
/** Moments that differ by a rounding error are the same picture. */
export const moment = (t: number) => Math.round(t * 1000);
/** The video's own pictures, at most about thirty a second. */
export const stride = (rate: number) => Math.max(1, Math.round(rate / 30)) / rate;
/**
 * Moves a time onto a picture of the video. Many videos of 60 pictures a second show every picture twice. Taking any of the 60 would make the
 * time between two looks sometimes too long and sometimes too short, and every speed with it. The time asked for lies a little after the picture is due,
 * so rounding never fetches the one before.
 */
export function onPicture(t: number, beat?: { first: number; rate: number }): number {
  if (!beat || !(beat.rate > 10)) return t; const step = stride(beat.rate); return beat.first + Math.max(0, Math.round((t - beat.first) / step + 1e-6)) * step + 0.2 / beat.rate;
}
export class AutoRun {
  readonly log: RunLog;
  private stop = new AbortController(); private crew: Crew | null = null; private reader: Reader | null = null; private ball: BallEye | null = null; private crops: Crop[];
  /** How many pictures may be on their way through the AI and the maths at once. */
  private busy = 4;
  /** People already found, by moment. The search and the detailed pass often need the very same picture. */
  private known = new Map<number, Promise<Seen[]>>();
  constructor(private o: { source: VideoSource; field: Field; size: number; onStep: (s: Step) => void; onPlay: (m: Made) => Promise<void> }) { const s = o.source; this.crops = halves(s.aspect); this.log = newLog(s.size(), s.duration); }
  get signal() { return this.stop.signal; }
  get stopped() { return this.stop.signal.aborted; }
  cancel() { this.stop.abort(); this.shut(new DOMException('Stopped', 'AbortError')); }
  private shut(e: Error) { this.crew?.close(e); this.crew = null; this.ball?.close(); this.ball = null; this.reader?.close(); this.reader = null; }
  private helper(): Helper { if (this.stop.signal.aborted || !this.crew) throw new DOMException('Stopped', 'AbortError'); return this.crew.next(); }
  /** Reads pictures in order. If the quick way breaks off, it carries on by jumping from the same picture. */
  private async *pictures(wants: Want[], shape: Shape): AsyncGenerator<Frame> {
    let i = 0; const { signal } = this.stop;
    try { for await (const f of this.reader!.read(wants)) { i++; yield f; } }
    catch (e) { if (signal.aborted || this.reader?.how.startsWith('jumping')) throw e; this.reader?.close(); if (this.ball) { this.ball.log.note += '; stopped: the video is read by jumping'; this.ball.close(); } this.reader = jumpReader(this.o.source, shape, signal, `jumping (broke off: ${(e as Error).message})`); this.log.reader = this.reader.how; }
    if (i < wants.length) for await (const f of this.reader!.read(wants.slice(i))) yield f;
  }
  private people(f: Frame, w: Work): Promise<Seen[]> {
    const have = this.known.get(moment(f.t)); if (have) return have;
    const { signal } = this.stop, go = async () => { await ready(signal, () => undefined); return lookAt(f.ai!.map((b) => b.slice(0)), signal); };
    // If the graphics card gives up in a long game, a new AI takes over from the same picture.
    // After the second time the card is left alone, and the processor does the rest.
    const again = (n: number) => (e: unknown): ReturnType<typeof go> => { if (signal.aborted || !n) throw e; return go().then((r) => { this.log.engine = getEngine(); return r; }).catch(again(n - 1)); };
    const p = go().catch(again(3)).then((r) => { w.ai += r.ms; w.looks += r.people.length; return onePerPerson(r.people.flatMap((q, i) => place(this.crops[i], q))); }); p.catch(() => undefined); this.known.set(moment(f.t), p); return p;
  }
  private took(f: Frame, w: Work) { w.pictures++; w.wait += f.wait; w.draw += f.draw; }

  /** Works through the video. With `only`, it skips the search and does just that stretch. */
  async run(only?: Window): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, { signal } = this.stop, { log } = this, free = hold(); s.pause();
    try {
      onStep({ stage: 'model', done: 0, total: 0 }); await ready(signal, (p) => onStep({ stage: 'model', done: p.done, total: p.total })); log.engine = getEngine(); const gpu = log.engine?.engine === 'gpu', crew = this.crew = new Crew(crewSize(navigator.hardwareConcurrency, gpu), (e) => this.shut(e)); this.busy = gpu ? 4 + crew.size * 2 : 4; log.helpers = crew.size; log.ready = performance.now() - log.began;
      const size = (h: number): [number, number] => [Math.round((h * s.aspect) / 2) * 2, h], shape: Shape = { small: size(270), big: size(540), ai: 512, crops: this.crops, ball: ballSize(s.aspect) };
      this.reader = await openReader(s, shape, signal); log.reader = this.reader.how;
      const windows = only ? [only] : pad(findPlays(await this.search(shape)), s.duration); log.windows = windows;
      const out = await this.build(windows, shape, !!only); log.total = performance.now() - log.began; return out;
    } finally { free(); log.card = { care: care(), failures: failures() }; this.shut(new DOMException('Stopped', 'AbortError')); if (import.meta.env.VITE_TRACE) console.log('trace', JSON.stringify(log)); }
  }

  /** A quick look twice a second (once on slow computers) to see when many people run at the same moment. */
  private async search(shape: Shape): Promise<Beat[]> {
    const { source: s, onStep } = this.o, w = this.log.search, dt = 0.12, first = 6;
    for (let step = 0.5; ; step = 1) {
      const wants: Want[] = [], beats: Beat[] = [], busy: Promise<void>[] = [], began = performance.now(); let last: Promise<unknown> = Promise.resolve(), looks = 0, slow = false;
      const beat = this.reader?.beat, on = (t: number) => onPicture(t, beat); this.known.clear(); for (let t = 0; t + dt < s.duration; t += step) wants.push({ t: on(t), big: true, ai: true }, { t: on(t + dt), big: true });
      let a: Frame | null = null, prev: Gray | undefined;
      for await (const f of this.pictures(wants, shape)) {
        this.took(f, w); if (!a) { a = f; continue; }
        const { t } = a, gone = (f.at ?? f.t) - (a.at ?? a.t), A = a.big!, B = f.big!, before = prev, seen = this.people(a, w), turn = last; a = null; prev = { ...B, d: B.d.slice() };
        const job = (async () => {
          const r = await this.helper().ask({ type: 'beat', t, dt: gone > 0.01 ? gone : dt, a: A, b: B, before, people: await seen }, [A.d.buffer, B.d.buffer, ...(before ? [before.d.buffer] : [])]); if (r.type !== 'beat') return;
          w.maths += r.ms; await turn; beats.push(r.beat); looks++; onStep({ stage: 'search', done: t, total: s.duration, left: ((performance.now() - began) / looks) * ((s.duration - t) / step) / 1000 });
        })();
        job.catch(() => undefined); last = job; busy.push(job); if (busy.length >= this.busy) await busy.shift();
        if (step < 1 && looks < first + this.busy && looks >= first && s.duration > 240 && (performance.now() - began) / looks > 700) { slow = true; break; }
      }
      await Promise.all(busy); w.time += performance.now() - began; if (slow) continue;
      this.log.step = step; this.log.beats = beats.map((b) => [+b.t.toFixed(2), Number.isFinite(b.run) ? +b.run.toFixed(1) : null, b.people, b.cut ? 1 : 0]); return beats;
    }
  }

  /** Starts the ball AI and says which pictures it wants from a stretch: all of them, up to thirty a second. */
  private async openBall(windows: Window[], shape: Shape, gpu: boolean): Promise<(p: Window) => number[]> {
    const beat = this.reader?.beat, none = () => []; if (!beat || !(beat.rate > 10)) { this.log.ball = { engine: 'none', workers: 0, ms: 0, pictures: 0, maths: 0, note: 'the video is read by jumping' }; return none; }
    const ball = this.ball = await BallEye.open(shape.ball, gpu && mayUseCard(), Math.max(1, Math.min(3, navigator.hardwareConcurrency >> 2)), (b) => { this.ball = b; }); this.log.ball = ball.log; if (this.stop.signal.aborted) throw new DOMException('Stopped', 'AbortError');
    const step = stride(beat.rate), many = windows.reduce((a, p) => a + (p.end - p.start) / step, 0);
    if (!ball.works) return none; if (ball.log.engine === 'cpu' && ball.log.ms * many > LONGEST) { ball.log.note += '; stopped: it would take too long without a graphics card'; ball.log.engine = 'none'; ball.close(); return none; }
    // A little after each picture is due, so rounding never fetches the one before.
    return (p) => { const l: number[] = []; for (let i = Math.max(0, Math.ceil((p.start - beat.first) / step)); beat.first + i * step < p.end; i++) l.push(beat.first + i * step + 0.2 / beat.rate); return l; };
  }

  /** Follows everyone through each stretch. The next stretch is already on its way while the last one is being worked out. */
  private async build(windows: Window[], shape: Shape, trust: boolean): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, w = this.log.build, gpu = getEngine()?.engine === 'gpu', hz = gpu ? 12 : 8, began = performance.now(), busy: Promise<void>[] = [], skipped: Skipped[] = [];
    const looks = await this.openBall(windows, shape, gpu), beat = this.reader?.beat, plan = windows.flatMap((p, k) => inOrder([...new Set(Array.from({ length: Math.ceil((p.end - p.start) * hz) }, (_, i) => onPicture(p.start + i / hz, beat)))].map((t, i) => ({ k, i, t })), looks(p).map((t) => ({ k, i: -1, t }))));
    const first = new Map<number, number>(); plan.forEach((q, n) => { if (q.i >= 0 && !first.has(moment(q.t))) first.set(moment(q.t), n); });
    // `sent` keeps the pictures of a stretch in order; `told` keeps the finished plays in order, though they are worked out side by side.
    let sent: Promise<unknown> = Promise.resolve(), told: Promise<unknown> = Promise.resolve(), hand: Promise<Helper> | null = null, n = 0, done = 0, made = 0, at = -1, prior: Made | null = null; this.log.hz = hz; const room = this.ball?.works ? this.busy * 2 : this.busy;
    for await (const f of this.pictures(plan.map(({ t, i }, n) => i < 0 ? { t, small: true, ball: true } : ({ t, small: true, big: i % 3 === 0, ai: !this.known.has(moment(t)) && first.get(moment(t)) === n })), shape)) {
      const q = plan[n++], end = plan[n]?.k !== q.k, step = () => { done++; onStep({ stage: 'play', done, total: plan.length, play: q.k + 1, plays: windows.length, left: ((performance.now() - began) / done) * (plan.length - done) / 1000 }); }; this.took(f, w);
      if (q.i < 0) {
        // The same picture twice, in a video with uneven pictures, would look like a ball that stops in the air.
        const t = f.at ?? q.t; if (f.ball && t !== at) busy.push((this.ball?.add(at = t, f.ball, f.small!) ?? Promise.resolve()).then(step)); else step(); if (busy.length >= room) await busy.shift(); continue;
      }
      if (q.i === 0) for (const t of this.known.keys()) if (t < moment(q.t)) this.known.delete(t); // never needed again
      const seen = this.people(f, w), before = sent, said = told, id = q.k;
      if (q.i === 0) { hand = before.then(async () => { const h = this.helper(); void h.ask({ type: 'begin', id, aspect: s.aspect }).catch(() => undefined); return h; }); hand.catch(() => undefined); }
      const mine = hand!, spots = end ? this.ball?.end() : null; spots?.catch(() => undefined); const post = (async () => {
        const who = await seen; await before; const h = await mine;
        return { frame: h.ask({ type: 'frame', id, t: f.at ?? q.t, small: f.small!, big: f.big, people: who }, f.big ? [f.small!.d.buffer, f.big.d.buffer] : [f.small!.d.buffer]), finish: end ? Promise.resolve(spots).then((ball) => h.ask({ type: 'finish', id, size: this.o.size, field: this.o.field, trust, ball: ball ?? undefined })) : null };
      })();
      post.then((p) => { p.frame.catch(() => undefined); p.finish?.catch(() => undefined); }, () => undefined); sent = post;
      const job = (async () => {
        const p = await post, r = await p.frame; if ('ms' in r) w.maths += r.ms; step();
      })();
      if (end) told = (async () => {
        await job; const e = await (await post).finish!, p = windows[q.k]; await said; if (e.type !== 'made') return; w.maths += e.ms;
        if ('made' in e.out && prior && samePlay(prior, e.out.made)) this.log.results.push({ ...p, snap: e.out.made.snap, why: 'same play' });
        else if ('made' in e.out) { const m = prior = e.out.made; made++; this.log.results.push({ ...p, snap: m.snap, players: m.tracks.length, doubts: m.doubts }); await this.o.onPlay(m); } else { skipped.push({ ...p, why: e.out.why }); this.log.results.push({ ...p, why: e.out.why }); }
      })();
      told.catch(() => undefined); job.catch(() => undefined); busy.push(job); if (busy.length >= room) await busy.shift();
    }
    await Promise.all(busy); await told; w.time = performance.now() - began; return { made, skipped };
  }
}
export type { Color };
