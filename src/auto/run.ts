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
import { pauses, playsIn, settledBy, underWay, type Beat } from './plays';
import { jumpReader, openReader, type Frame, type Reader, type Shape, type Want } from './reader';

export type Step = { stage: 'model' | 'search' | 'play' | 'board'; done: number; total: number; play?: number; plays?: number; left?: number; /** How much of the whole video is done, 0 to 1, when it is worked through in stretches. */ all?: number; /** The stretch goes up to here, in seconds. */ upTo?: number };
export type Window = { start: number; end: number };
/** What has to be known about the play before, to tell a new snap from more of the same play. */
export type Before = Pick<Made, 'snap' | 'end' | 'doubts'>;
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
  const offense: Side = ours ? 'us' : 'them', other: Side = ours ? 'them' : 'us', tracks = m.tracks.map((k) => ({ id: uid(), side: k.offence ? offense : other, color: k.color, points: k.points, passer: k.passer, target: k.target, puller: k.puller, taker: k.taker })), saw: Saw | undefined = m.ball && { snap: m.snap, throw: m.ball.throw, catch: m.ball.catch, targetId: tracks.find((k) => k.target)?.id, result: m.ball.result, ...(m.ball.result === 'interception' && { takerId: tracks.find((k) => k.taker)?.id }), ...(m.ball.dead && { dead: true }), ...(m.ball.turned && { turned: true }), ...(m.ball.pull && { pull: m.ball.pull.t, pullerId: tracks.find((k) => k.puller)?.id }) };
  return {
    id: uid(), gameId: game.id, start: m.start, end: m.end, offense, dir: m.dir, moments: { snap: m.snap, ...(saw?.throw !== undefined && { throw: saw.throw }), ...(saw?.catch !== undefined && { catch: saw.catch }) }, ...(saw?.targetId && { targetId: saw.targetId }), ...(saw?.result && { result: saw.result }), losX: m.view.at.x, view: m.view, auto: { doubts: m.doubts, ball: 1, ...(saw && { saw }) },
    passerId: tracks.find((k) => k.passer)?.id, tracks: tracks.map(({ passer, target, puller, taker, ...k }) => k), drawings: [], comments: [],
  };
}

/** Without a graphics card the search for the ball may take this long, in milliseconds. */
const LONGEST = 25 * 60000;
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
  /** Everything the search has seen, how far apart it looks, and the last picture, to tell a cut from the next one. */
  private beats: Beat[] = []; private apart = 0; private last: Gray | undefined;
  /** The play before, and how many stretches were followed already. */
  private prior: Before | null = null; private count = 0; private looks: ((p: Window) => number[]) | null = null;
  /** Finished plays are told in order, though they are worked out side by side. Work goes on while one waits to be taken. */
  private told: Promise<unknown> = Promise.resolve(); private wrong: { why: unknown } | null = null; private out: { made: number; skipped: Skipped[] } = { made: 0, skipped: [] };
  constructor(private o: { source: VideoSource; field: Field; size: number; onStep: (s: Step) => void; onPlay: (m: Made) => Promise<void>; /** All plays that start before this moment are done. */ onDone?: (until: number) => Promise<void> }) { const s = o.source; this.crops = halves(s.aspect); this.log = newLog(s.size(), s.duration); }
  get signal() { return this.stop.signal; }
  get stopped() { return this.stop.signal.aborted; }
  cancel() { this.stop.abort(); this.shut(new DOMException('Stopped', 'AbortError')); }
  private shut(e: Error) { this.crew?.close(e); this.crew = null; this.ball?.close(); this.ball = null; this.reader?.close(); this.reader = null; }
  private helper(): Helper { if (this.stop.signal.aborted || !this.crew) throw new DOMException('Stopped', 'AbortError'); return this.crew.next(); }
  /** Reads pictures in order. If the quick way breaks off, it carries on by jumping from the same picture. */
  private async *pictures(wants: Want[], shape: Shape): AsyncGenerator<Frame> {
    let i = 0; const { signal } = this.stop; if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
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

  /** Works through the video. With `only`, it skips the search and does just that stretch. With `on`, it goes on in the middle, after the plays that are there already. */
  async run(only?: Window, on?: { from: number; had: Window[]; prior?: Before }): Promise<{ made: number; skipped: Skipped[] }> {
    const { source: s, onStep } = this.o, { signal } = this.stop, { log } = this, free = hold(); s.pause();
    try {
      onStep({ stage: 'model', done: 0, total: 0 }); await ready(signal, (p) => onStep({ stage: 'model', done: p.done, total: p.total })); log.engine = getEngine(); const gpu = log.engine?.engine === 'gpu', crew = this.crew = new Crew(crewSize(navigator.hardwareConcurrency, gpu), (e) => this.shut(e)); this.busy = gpu ? 4 + crew.size * 2 : 4; log.helpers = crew.size; log.ready = performance.now() - log.began;
      const size = (h: number): [number, number] => [Math.round((h * s.aspect) / 2) * 2, h], shape: Shape = { small: size(270), big: size(540), ai: 512, crops: this.crops, ball: ballSize(s.aspect) };
      this.reader = await openReader(s, shape, signal); log.reader = this.reader.how;
      this.prior = on?.prior ?? null; if (only) await this.build([only], shape, true); else await this.through(shape, on?.from ?? 0, [...on?.had ?? []]);
      await this.told; const { out } = this; log.total = performance.now() - log.began; if (this.reader?.tried) log.reader += `; ${this.reader.tried}`; return out;
    } finally { free(); log.card = { care: care(), failures: failures() }; this.shut(new DOMException('Stopped', 'AbortError')); if (import.meta.env.VITE_TRACE) console.log('trace', JSON.stringify(log)); }
  }

  /** Searches a stretch, builds the replays in it, and goes on with the next, so there is something to watch early on. */
  private async through(shape: Shape, from: number, had: Window[]): Promise<void> {
    const { source: s, onDone } = this.o, D = s.duration, ends = pauses(D, from), began = performance.now(), one = ends.length === 1; let done = from, at = Math.max(0, from - LEAD), all = 0, share = 0.3;
    for (const end of ends) {
      if (this.wrong) throw this.wrong.why; const a = at, t0 = performance.now(), tell = (part: number) => (step: Step) => {
        if (one) return this.o.onStep(step); const k = step.stage === 'search' ? ((step.done - a) / (end - a)) * share : share + (1 - share) * (step.total ? step.done / step.total : 1); all = Math.max(all, Math.min(1, (a - from + (end - a) * Math.max(0, Math.min(1, k))) / (D - from)));
        // How long it takes is only known once a whole stretch is behind it, with its replays.
        this.o.onStep({ ...step, all, upTo: end, left: part ? ((performance.now() - began) / all) * (1 - all) / 1000 : undefined });
      }, on = tell(end === ends[0] ? 0 : 1);
      await this.search(shape, a, end, on); at = end; if (end < D && !underWay(this.beats)) continue;
      const t1 = performance.now(), until = settledBy(end, D), found = playsIn(this.beats, done, end >= D ? Infinity : until, had); had.push(...found);
      if (found.length) { await this.build(pad(found, D), shape, false, on, (D - from) / (end - from)); share = Math.max(0.05, Math.min(0.9, (t1 - t0) / (performance.now() - t0))); }
      done = until; this.tell(async () => { await onDone?.(until); });
    }
  }
  private tell(what: () => Promise<void>) { this.told = this.told.then(what); this.told.catch((why) => { this.wrong ??= { why }; }); }

  /** A quick look twice a second (once on slow computers) to see when many people run at the same moment. */
  private async search(shape: Shape, from: number, to: number, onStep: (s: Step) => void): Promise<void> {
    const { source: s } = this.o, w = this.log.search, dt = 0.12, first = 6, fresh = !this.apart;
    for (let step = this.apart || 0.5; ; step = 1) {
      const wants: Want[] = [], beats: Beat[] = [], busy: Promise<void>[] = [], began = performance.now(); let last: Promise<unknown> = Promise.resolve(), looks = 0, slow = false;
      const beat = this.reader?.beat, on = (t: number) => onPicture(t, beat); for (const t of this.known.keys()) if (t < moment(from - EARLIER)) this.known.delete(t); for (let t = Math.ceil(from / step - 1e-6) * step; t < to && t + dt < s.duration; t += step) wants.push({ t: on(t), big: true, ai: true }, { t: on(t + dt), big: true });
      let a: Frame | null = null, prev = this.last;
      for await (const f of this.pictures(wants, shape)) {
        this.took(f, w); if (!a) { a = f; continue; }
        const { t } = a, gone = (f.at ?? f.t) - (a.at ?? a.t), A = a.big!, B = f.big!, before = prev, seen = this.people(a, w), turn = last; a = null; prev = { ...B, d: B.d.slice() };
        const job = (async () => {
          const r = await this.helper().ask({ type: 'beat', t, dt: gone > 0.01 ? gone : dt, a: A, b: B, before, people: await seen }, [A.d.buffer, B.d.buffer, ...(before ? [before.d.buffer] : [])]); if (r.type !== 'beat') return;
          w.maths += r.ms; await turn; beats.push(r.beat); looks++; onStep({ stage: 'search', done: t, total: s.duration, left: ((performance.now() - began) / looks) * ((to - t) / step) / 1000 });
        })();
        job.catch(() => undefined); last = job; busy.push(job); if (busy.length >= this.busy) await busy.shift();
        if (fresh && step < 1 && looks < first + this.busy && looks >= first && s.duration > 240 && (performance.now() - began) / looks > 700) { slow = true; break; }
      }
      await Promise.all(busy); w.time += performance.now() - began; if (slow) continue;
      this.apart = this.log.step = step; this.last = prev; this.beats.push(...beats); this.log.beats.push(...beats.map((b) => [+b.t.toFixed(2), Number.isFinite(b.run) ? +b.run.toFixed(1) : null, b.people, b.cut ? 1 : 0])); return;
    }
  }

  /** Starts the ball AI and says which pictures it wants from a stretch: all of them, up to thirty a second. */
  private async openBall(windows: Window[], shape: Shape, gpu: boolean, /** The whole video is this many times longer than what was searched so far. */ more: number): Promise<(p: Window) => number[]> {
    const beat = this.reader?.beat, none = () => []; if (!beat || !(beat.rate > 10)) { this.log.ball = { engine: 'none', workers: 0, ms: 0, pictures: 0, maths: 0, note: 'the video is read by jumping' }; return none; }
    const ball = this.ball = await BallEye.open(shape.ball, gpu && mayUseCard(), Math.max(1, Math.min(3, navigator.hardwareConcurrency >> 2)), (b) => { this.ball = b; }); this.log.ball = ball.log; if (this.stop.signal.aborted) throw new DOMException('Stopped', 'AbortError');
    const step = stride(beat.rate), many = more * windows.reduce((a, p) => a + Math.max(0, p.end - p.start - 2) / step, 0);
    if (!ball.works) return none; if (ball.log.engine === 'cpu' && ball.log.ms * many > LONGEST) { ball.log.note += '; stopped: it would take too long without a graphics card'; ball.log.engine = 'none'; ball.close(); return none; }
    // A little after each picture is due, so rounding never fetches the one before.
    return (p) => { const l: number[] = []; for (let i = Math.max(0, Math.ceil((p.start - beat.first) / step)); beat.first + i * step < p.end; i++) l.push(beat.first + i * step + 0.2 / beat.rate); return l; };
  }

  /**
   * Follows everyone through each stretch, and then looks for the ball in those that are plays, from just before the snap. In a whole match that is
   * about a third of the pictures. The ball of one stretch is looked for while the people of the next ones are being worked out.
   */
  private async build(windows: Window[], shape: Shape, trust: boolean, onStep = this.o.onStep, more = 1): Promise<void> {
    const { source: s } = this.o, w = this.log.build, gpu = getEngine()?.engine === 'gpu', hz = gpu ? 12 : 8, began = performance.now(), { out } = this, ask = { size: this.o.size, field: this.o.field, trust }, base = this.count; this.count += windows.length; this.log.windows.push(...windows);
    const looks = this.looks ??= await this.openBall(windows, shape, gpu, more), beat = this.reader?.beat, plan = windows.map((p) => [...new Set(Array.from({ length: Math.ceil((p.end - p.start) * hz) }, (_, i) => onPicture(p.start + i / hz, beat)))]); this.log.hz = hz;
    // The share of pictures with the ball is a guess until it is known when the snap is.
    const guess = windows.map((p) => looks({ start: Math.min(p.end, p.start + 2), end: p.end }).length); let done = 0, far = 0, share = 0, at = -1, total = [...plan.map((l) => l.length), ...guess].reduce((a, b) => a + b, 0);
    const step = (k: number, n = 1) => { done += n; far = Math.max(far, k); share = Math.max(share, Math.min(1, done / total)); onStep({ stage: 'play', done: share * total, total, play: far + 1, plays: windows.length, left: done ? ((performance.now() - began) / done) * (total - done) / 1000 : undefined }); };
    // `sent` keeps the pictures in order.
    let sent: Promise<unknown> = Promise.resolve(); const ends: Promise<unknown>[] = [], busy: Promise<unknown>[] = [], room = async (most: number) => { if (busy.length >= most) await busy.shift(); }, keep = <T,>(p: Promise<T>) => { p.catch(() => undefined); return p; };
    type Next = { k: number; h: Promise<Helper>; when: Promise<{ from: number; to: number } | null>; known: boolean }; const next: Next[] = [];

    const people = async (k: number) => {
      const l = plan[k], before = sent, h = keep(before.then(() => { const h = this.helper(); keep(h.ask({ type: 'begin', id: base + k, aspect: s.aspect })); return h; })); let n = 0; if (!l.length) return;
      for (const t of this.known.keys()) if (t < moment(l[0])) this.known.delete(t); // never needed again
      for await (const f of this.pictures(l.map((t, i) => ({ t, small: true, big: i % 3 === 0, ai: !this.known.has(moment(t)) })), shape)) {
        const t = l[n++]; this.took(f, w); const seen = this.people(f, w), prev = sent;
        const post = keep((async () => { const who = await seen; await prev; const to = await h; return { frame: keep(to.ask({ type: 'frame', id: base + k, t: f.at ?? t, small: f.small!, big: f.big, people: who }, f.big ? [f.small!.d.buffer, f.big.d.buffer] : [f.small!.d.buffer])) }; })()); sent = post;
        busy.push(keep((async () => { const r = await (await post).frame; if ('ms' in r) w.maths += r.ms; step(k); })())); await room(this.busy);
      }
      const last = sent, when = keep((async () => { await last; const r = await (await h).ask({ type: 'when', id: base + k, ...ask }); if (r.type !== 'when') return null; w.maths += r.ms; return 'from' in r.at ? r.at : null; })()), q: Next = { k, h, when, known: false }; keep(when.then(() => { q.known = true; })); next.push(q);
    };
    const ball = async ({ k, h, when }: Next) => {
      const p = await when, l = p && this.ball?.works ? looks({ start: p.from, end: p.to }) : []; let n = 0; total += l.length - guess[k];
      if (l.length) for await (const f of this.pictures(l.map((t) => ({ t, small: true, ball: true })), shape)) {
        // The same picture twice, in a video with uneven pictures, would look like a ball that stops in the air.
        this.took(f, w); const t = f.at ?? l[n]; n++; if (f.ball && t !== at) busy.push(keep((this.ball?.add(at = t, f.ball, f.small!) ?? Promise.resolve()).then(() => step(k)))); else step(k); await room(this.busy * 2);
      }
      const spots = l.length ? keep(this.ball?.end() ?? Promise.resolve(null)) : Promise.resolve(null), end = keep((async () => (await h).ask({ type: 'finish', id: base + k, ...ask, ball: (await spots) ?? undefined }))());
      ends.push(end); this.tell(async () => {
        const e = await end, p = windows[k]; if (e.type !== 'made') return; w.maths += e.ms;
        if ('made' in e.out && this.prior && samePlay(this.prior, e.out.made)) this.log.results.push({ ...p, snap: e.out.made.snap, why: 'same play' });
        else if ('made' in e.out) { const m = this.prior = e.out.made; out.made++; this.log.results.push({ ...p, snap: m.snap, players: m.tracks.length, doubts: m.doubts }); await this.o.onPlay(m); } else { out.skipped.push({ ...p, why: e.out.why }); this.log.results.push({ ...p, why: e.out.why }); }
      });
    };
    for (let k = 0; k < windows.length; k++) { await people(k); while (next.length && (next[0].known || next.length > AHEAD)) await ball(next.shift()!); }
    while (next.length) await ball(next.shift()!);
    await Promise.all([...busy, ...ends]); w.time += performance.now() - began;
  }
}
/** Going on in the middle of a video, the search starts this much earlier, in seconds, to know how it was before the first snap. */
const LEAD = 10;
/** A play that began this long before the end of a stretch, in seconds, is built in the next one. What was seen of the people there is kept for it. */
const EARLIER = 30;
/** So many stretches may wait for their ball. */
const AHEAD = 3;
export type { Color };
