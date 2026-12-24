// How careful the app is with the graphics card. Every use of it by the AI goes through `Card`, and the replay follows the limits below.
// A web page cannot read a card's temperature. What it can do is ask for less: one piece of work at a time, a rest after each, and nothing at all when nobody needs it.

export type Care = 'normal' | 'gentle' | 'off';
/** How long the card rests after a piece of work, as a share of the time it took: at most 80 % busy, or at most half of the time. */
export const REST: Record<Care, number> = { normal: 0.25, gentle: 1, off: 1 };
/** A single piece of work may not take longer than this, in milliseconds. Windows restarts the driver of a card that is stuck for about two seconds. */
export const HEAVY = 1000;
/** No answer for this long means the card or its driver is stuck. */
const SILENT = 20000;
/** After this many failures the card is left alone until the page is opened again. */
const STRIKES = 2;
/** The replay: at least this many milliseconds between two pictures (about 75 a second), however fast the screen is, and never more points than this, however sharp it is. */
export const GAP = 13, POINTS = 2560 * 1440;
/** The AI leaves the card this long after the last use, in milliseconds. */
export const LEAVE = 15000;
/** A replay on repeat stops by itself when nobody has touched anything for this long. */
export const ALONE = 5 * 60000;

let strikes = 0, struck = -Infinity;
/** Counts a failure. When the driver starts again, everything on the card fails at the same moment; that is one failure. */
export const strike = (now = Date.now()) => { if (now - struck > 5000) strikes++; struck = now; };
/** Is this the card or its driver giving up, and not just an AI that does not suit it? Then nothing else is tried on it. */
export const gaveUp = (e: unknown) => /graphics card (was taken away|did not answer)/.test(e instanceof Error ? e.message : String(e));
export const failures = () => strikes;
export const care = (set?: Care): Care => { try { if (set) localStorage.setItem('ffa-card', set); const v = localStorage.getItem('ffa-card'); return v === 'gentle' || v === 'off' ? v : 'normal'; } catch { return set ?? 'normal'; } };
export const mayUseCard = () => care() !== 'off' && strikes < STRIKES;

/** How sharp the replay may be drawn on a screen part of this size. */
export const sharpness = (w: number, h: number, screen: number) => Math.max(0.5, Math.min(2, screen, Math.sqrt(POINTS / Math.max(1, w * h))));

type Locks = { request(name: string, job: () => Promise<void>): Promise<unknown> };
const mid = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];
/** The way to the graphics card. All workers and all open pages of the app wait in one line, so there is only ever one piece of work on it. */
export class Card {
  /** Longer rests, while the card is much slower than it was: it is hot, or something else needs it. */ ease = 1; eased = 0;
  private times: number[] = []; private usual = 0; private last: Promise<unknown> = Promise.resolve(); private lost: Error | null = null; private alarm = new Set<(e: Error) => void>();
  constructor(private rest: number, private o: { locks?: Locks; now?: () => number; wait?: (ms: number) => Promise<unknown> } = {}) { this.o.locks ??= (globalThis.navigator as { locks?: Locks } | undefined)?.locks; }
  /** Nothing more is sent to a card that was taken away, for example when its driver starts again. "Destroyed" is no failure: the app closed that AI itself. */
  watch(device: { lost: Promise<{ reason?: string; message?: string }> }) { void device.lost.then((i) => { if (i.reason === 'destroyed') return; this.lost = new Error(`the graphics card was taken away (${i.reason || 'unknown'})`); this.alarm.forEach((f) => f(this.lost!)); }); }
  use<T>(job: () => Promise<T>, longest = SILENT, /** How many equal parts it had, known once it is done. */ parts: () => number = () => 1): Promise<T> {
    const now = this.o.now ?? (() => performance.now()), wait = this.o.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    return new Promise<T>((ok, no) => {
      const turn = async () => {
        if (this.lost) return no(this.lost); const t0 = now(); let timer: ReturnType<typeof setTimeout> | undefined, stop!: (e: Error) => void; const quit = new Promise<never>((_, n) => { stop = n; }); this.alarm.add(stop);
        timer = setTimeout(() => stop(new Error('the graphics card did not answer')), longest);
        try { ok(await Promise.race([job(), quit])); } catch (e) { no(e); } finally { clearTimeout(timer); this.alarm.delete(stop); }
        // The answer is already on its way; the next piece of work still has to wait.
        const ms = now() - t0; this.learn(ms / Math.max(1, parts())); await wait(Math.min(3000, ms * this.rest * this.ease));
      };
      const alone = () => { this.last = this.last.then(turn); return this.last; };
      if (!this.o.locks) void alone(); else this.o.locks.request('ffa-graphics-card', turn).catch(alone);
    });
  }
  /** By the time each part took: a bigger piece of work takes longer, but that does not make the card slow. */
  private learn(ms: number) {
    this.times.push(ms); if (this.times.length < 24) return; const m = mid(this.times); this.times = [];
    if (!this.usual) { this.usual = m; return; } this.usual = Math.min(this.usual, m);
    if (m > this.usual * 2) { this.ease = Math.min(8, this.ease * 2); this.eased++; } else this.ease = Math.max(1, this.ease / 2);
  }
}
