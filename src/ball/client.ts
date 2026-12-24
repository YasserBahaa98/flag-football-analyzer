// Shares the search for the ball out over a few workers. Each takes a second or so of pictures at a time.
import { care, mayUseCard, REST, strike } from '../core/care';
import type { Gray } from '../core/camera';
import type { Seen } from './finder';
import type { BallAsk, BallReply } from './worker';
import netUrl from './ball.onnx?url';
import halfUrl from './ball16.onnx?url';

export type BallLog = { engine: 'gpu' | 'cpu' | 'none'; workers: number; ms: number; pictures: number; /** Milliseconds spent lining pictures up. */ maths: number; note: string };
/** The size the AI looks at: 1280 points along the longer side, in steps of sixteen. */
export const ballSize = (aspect: number): [number, number] => { const r = (v: number) => Math.max(16, Math.round(v / 16) * 16); return aspect >= 1 ? [1280, r(1280 / aspect)] : [r(1280 * aspect), 1280]; };

/** One worker. It answers in the order it was asked. */
class Eye {
  private w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); private took: (() => void)[] = []; private spots = new Map<number, (l: Seen[]) => void>(); private up: ((r: Extract<BallReply, { type: 'ready' }>) => void) | null = null;
  constructor(private onFail: (e: Error) => void, private onTook: (ms: number) => void) {
    this.w.onerror = (e) => this.onFail(new Error(e.message || 'could not start'));
    this.w.onmessage = ({ data }: MessageEvent<BallReply>) => {
      if (data.type === 'ready') { if (data.upset) strike(); this.up?.(data); } else if (data.type === 'took') { this.onTook(data.ms); this.took.shift()?.(); } else if (data.type === 'spots') { this.spots.get(data.run)?.(data.looks); this.spots.delete(data.run); } else this.onFail(new Error(data.message));
    };
  }
  load(q: Extract<BallAsk, { type: 'load' }>) { return new Promise<Extract<BallReply, { type: 'ready' }>>((ok) => { this.up = ok; this.w.postMessage(q); }); }
  picture(q: Extract<BallAsk, { type: 'picture' }>) { return new Promise<void>((ok) => { this.took.push(ok); this.w.postMessage(q, [q.px, q.small.d.buffer as ArrayBuffer]); }); }
  end(run: number) { return new Promise<Seen[]>((ok) => { this.spots.set(run, ok); this.w.postMessage({ type: 'end', run } satisfies BallAsk); }); }
  close() { this.w.terminate(); this.took.splice(0).forEach((f) => f()); this.spots.forEach((f) => f([])); this.spots.clear(); }
}
type Shot = { t: number; px: ArrayBuffer; small: Gray };
const copy = (s: Shot): Shot => ({ t: s.t, px: s.px.slice(0), small: { ...s.small, d: s.small.d.slice() } });

/** A start that takes longer than this, in milliseconds, is given up, and the replays are made without the ball. */
const PATIENCE = 120000;
/** Looks for the ball. If anything goes wrong it falls silent: replays are then made without it, as before. */
export class BallEye {
  readonly log: BallLog = { engine: 'none', workers: 0, ms: 0, pictures: 0, maths: 0, note: '' };
  private eyes: Eye[] = []; private dead = false; private turn = 0; private run = 0; private n = 0; private held: Shot[] = []; private parts: Promise<Seen[]>[] = []; private wake: (() => void)[] = [];
  private fail = (e: Error) => { if (this.dead) return; if (this.log.engine === 'gpu') strike(); this.log.note += `${this.log.note && '; '}stopped: ${e.message}`; this.close(); };
  /** `most` is how many workers may help. Null when the ball cannot be looked for on this computer. */
  static async open(size: [number, number], card: boolean, most: number, /** Gets it before it is ready, so it can be closed while it loads. */ early?: (b: BallEye) => void): Promise<BallEye> {
    const b = new BallEye(); early?.(b); const slow = setTimeout(() => b.fail(new Error('it took too long to start')), PATIENCE),  took = (ms: number) => { b.log.maths += ms; b.log.pictures++; }, ask = (gpu: boolean) => ({ type: 'load' as const, url: new URL(netUrl, location.href).href, half: new URL(halfUrl, location.href).href, size, card: gpu && mayUseCard(), rest: REST[care()] }), gone = new Promise<null>((ok) => { b.wake.push(() => ok(null)); });
    const first = new Eye(b.fail, took); b.eyes.push(first); const r = await Promise.race([first.load(ask(card)), gone]); clearTimeout(slow); if (!r || b.dead) return b;
    b.log.engine = r.engine; b.log.ms = r.ms; b.log.note = r.note;
    // Without a graphics card the first one already uses the cores there are.
    if (r.engine === 'gpu') for (let i = 1; i < most && !b.dead; i++) {
      let up = false, off!: () => void; const no = new Promise<null>((ok) => { off = () => ok(null); }), late = setTimeout(() => off(), PATIENCE / 4), e = new Eye((x) => (up ? b.fail(x) : off()), took), q = await Promise.race([e.load(ask(true)), no, gone]); clearTimeout(late);
      if (q?.engine !== 'gpu' || b.dead) { e.close(); break; } up = true; b.eyes.push(e);
    }
    b.log.workers = b.eyes.length; return b;
  }
  get works() { return !this.dead && this.log.engine !== 'none'; }
  /** Hands in the next picture. The answer means there is room for more. */
  add(t: number, px: ArrayBuffer, small: Gray): Promise<void> {
    if (!this.works) return Promise.resolve(); const PART = 24, shot: Shot = { t, px, small }, eye = this.eyes[this.turn], keep = this.eyes.length > 1 && this.n >= PART - 1;
    if (keep) this.held.push(copy(shot)); const last = this.held.length === 2, job = eye.picture({ type: 'picture', run: this.run, ...shot, mine: !last && !(this.n === 0 && this.parts.length > 0) }); this.n++;
    // The last picture of a part and the one after it also start the next part, so every picture has both its neighbours somewhere.
    if (last) { this.parts.push(eye.end(this.run)); this.next(); const [a, b] = this.held.splice(0); void this.add(a.t, a.px, a.small); return Promise.all([job, this.add(b.t, b.px, b.small)]).then(() => undefined); }
    return job;
  }
  private next() { this.turn = (this.turn + 1) % this.eyes.length; this.run++; this.n = 0; }
  /** Closes the play: everything seen since the last time, in order. Null when the ball was not looked for all the way. */
  async end(): Promise<Seen[] | null> {
    if (!this.works) return null; this.parts.push(this.eyes[this.turn].end(this.run)); this.held = []; const parts = this.parts.splice(0); this.next();
    const l = (await Promise.all(parts)).flat(); return this.dead ? null : l.sort((a, b) => a.t - b.t);
  }
  close() { this.dead = true; this.eyes.forEach((e) => e.close()); this.eyes = []; this.wake.splice(0).forEach((f) => f()); }
}
