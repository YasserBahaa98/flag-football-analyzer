// Pictures from a video, in order. Straight through the file when the browser can, otherwise by jumping to each moment.
import { toGray, type Gray } from '../core/camera';
import type { VideoSource } from '../ui/source';
import type { Frame, ReadAsk, ReadReply, Shape, Want } from './reader.worker';

export type { Frame, Shape, Want };
export interface Reader { how: string; /** What it found out about the ways to unpack this video. */ tried?: string; /** When the pictures of the video come: the first one, and how many a second. Only known when reading straight through. */ beat?: { first: number; rate: number }; read(wants: Want[]): AsyncGenerator<Frame, void, unknown>; close(): void }
const stopped = () => new DOMException('Stopped', 'AbortError');

export function jumpReader(s: VideoSource, shape: Shape, signal: AbortSignal, how = 'jumping'): Reader {
  const canvas = (w: number, h: number) => { const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; return c; };
  const small = canvas(...shape.small), big = canvas(...shape.big), ai = canvas(shape.ai, shape.ai);
  const gray = (c: OffscreenCanvasRenderingContext2D): Gray => { const { width: w, height: h } = c.canvas; c.drawImage(s.frame(), 0, 0, w, h); return toGray(c.getImageData(0, 0, w, h).data, w, h); };
  return {
    how, close: () => undefined,
    async *read(wants) {
      for (const q of wants) {
        if (signal.aborted) throw stopped(); if (q.ball) { yield { t: q.t, wait: 0, draw: 0 }; continue; } const t0 = performance.now(); await s.seek(q.t); const t1 = performance.now(), [vw, vh] = s.size(), f: Frame = { t: q.t, wait: t1 - t0, draw: 0 };
        if (q.small) f.small = gray(small); if (q.big) f.big = gray(big);
        if (q.ai) f.ai = shape.crops.map((c) => { ai.drawImage(s.frame(), c.x * vw, c.y * vh, c.w * vw, c.h * vh, 0, 0, shape.ai, shape.ai); return ai.getImageData(0, 0, shape.ai, shape.ai).data.buffer; });
        f.draw = performance.now() - t1; yield f;
      }
    },
  };
}

class Stream implements Reader {
  how = 'straight through'; tried = ''; beat?: Reader['beat']; private w = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' }); private run = 0;
  constructor(private signal: AbortSignal) {}
  close() { this.w.terminate(); }
  open(file: File, shape: Shape) {
    return new Promise<[number, number]>((ok, no) => {
      const late = setTimeout(() => no(new Error('no answer')), 15000); this.w.onerror = (e) => { clearTimeout(late); no(new Error(e.message || 'could not start')); };
      this.w.onmessage = ({ data }: MessageEvent<ReadReply>) => { clearTimeout(late); if (data.type === 'open') { this.how = `straight through (${data.codec})`; this.beat = { first: data.first, rate: data.rate }; ok(data.size); } else no(new Error(data.type === 'error' ? data.message : 'mixed up')); };
      this.w.postMessage({ type: 'open', file, shape } satisfies ReadAsk);
    });
  }
  async *read(wants: Want[]) {
    const run = ++this.run, have: Frame[] = []; let end = false, bad: Error | null = null, wake: () => void = () => undefined; const quit = () => { bad = stopped(); wake(); }; if (this.signal.aborted) throw stopped(); this.signal.addEventListener('abort', quit, { once: true });
    this.w.onerror = (e) => { bad = new Error(e.message || 'The video could not be read'); wake(); };
    this.w.onmessage = ({ data }: MessageEvent<ReadReply>) => { if (!('run' in data) || data.run !== run) return; if (data.type === 'frame') have.push(data.frame); else if (data.type === 'end') { end = true; this.tried = data.how ?? ''; } else bad = new Error((data as { message: string }).message); wake(); };
    this.w.postMessage({ type: 'read', run, wants, ahead: 6 } satisfies ReadAsk);
    try {
      for (;;) {
        while (!have.length && !end && !bad) await new Promise<void>((ok) => { wake = ok; }); if (bad) throw bad; const f = have.shift(); if (!f) return;
        this.w.postMessage({ type: 'more', run } satisfies ReadAsk); yield f;
      }
    } finally { this.signal.removeEventListener('abort', quit); this.run++; }
  }
}

/** How different two pictures are, leaving out an even difference in brightness: browsers read some colour settings in two ways. */
export function apart(a: Gray, b: Gray): number {
  let m = 0, d = 0; const n = a.d.length; for (let i = 0; i < n; i++) m += a.d[i] - b.d[i]; m /= n; for (let i = 0; i < n; i++) d += Math.abs(a.d[i] - b.d[i] - m); return d / n + Math.max(0, Math.abs(m) - 10);
}
/** Opens the quick way and compares a few pictures with the normal player, because plays are stored as the player's times. */
export async function openReader(s: VideoSource, shape: Shape, signal: AbortSignal): Promise<Reader> {
  const jump = (why: string) => jumpReader(s, shape, signal, `jumping (${why})`); if (typeof VideoDecoder === 'undefined') return jump('not supported by this browser');
  const q = new Stream(signal);
  try {
    const size = await q.open(s.file, shape), [w, h] = s.size(); if (Math.abs(size[0] / size[1] - w / h) > 0.02) throw new Error('turned differently');
    const wants = [0.12, 0.5, 0.86].map((k) => ({ t: s.duration * k, small: true })), a = jumpReader(s, shape, signal).read(wants);
    for await (const f of q.read(wants)) { const g = (await a.next()).value as Frame, d = apart(f.small!, g.small!); if (d > 4) throw new Error(`pictures differ by ${d.toFixed(1)}`); }
    return q;
  } catch (e) { q.close(); if (signal.aborted) throw stopped(); return jump(e instanceof Error ? e.message : String(e)); }
}
