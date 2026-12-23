// Several helpers that do the heavy maths side by side, each on its own processor core.
import type { AutoAsk, AutoReply } from './worker';

type Wait = { ok: (r: AutoReply) => void; no: (e: Error) => void };
/** One helper. It answers in the order it was asked. */
export class Helper {
  private w: Worker; private waits: Wait[] = []; private over: Error | null = null;
  constructor(private onFail: (e: Error) => void) {
    this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.w.onerror = (e) => this.onFail(new Error(e.message || 'The video could not be worked through in this browser'));
    this.w.onmessage = ({ data }: MessageEvent<AutoReply>) => { const q = this.waits.shift(); if (data.type === 'error') q?.no(new Error(data.message)); else q?.ok(data); };
  }
  get load() { return this.waits.length; }
  ask(m: AutoAsk, move: Transferable[] = []): Promise<AutoReply> { if (this.over) return Promise.reject(this.over); return new Promise((ok, no) => { this.waits.push({ ok, no }); this.w.postMessage(m, move); }); }
  close(e: Error) { this.over = e; this.w.terminate(); const l = this.waits; this.waits = []; l.forEach((q) => q.no(e)); }
}
/** With a graphics card the processor is free for the maths. Without one, the AI needs nearly all of it. */
export const crewSize = (cores: number, gpu: boolean) => (gpu ? Math.max(1, Math.min(8, cores >> 1)) : cores >= 4 ? 2 : 1);
export class Crew {
  private all: Helper[] = []; private over: Error | null = null;
  constructor(readonly size: number, private onFail: (e: Error) => void) {}
  /** The helper with the least to do. New ones start only when the others are busy. */
  next(): Helper {
    if (this.over) throw this.over;
    const free = this.all.length ? this.all.reduce((a, b) => (b.load < a.load ? b : a)) : null; if (free && (!free.load || this.all.length >= this.size)) return free;
    const h = new Helper(this.onFail); this.all.push(h); return h;
  }
  close(e: Error) { this.over = e; this.all.forEach((h) => h.close(e)); this.all = []; }
}
