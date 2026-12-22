// One interface for "something with frames": a real video file, or the drawn demo.
import { useEffect, useState } from 'preact/hooks';
import { DEMO_CAMS, camFor, demoGames } from '../demo/demo';
import { drawDemo } from '../demo/draw';

export interface Source {
  el: HTMLElement; duration: number; aspect: number; demo: boolean;
  readonly time: number; readonly playing: boolean; rate: number;
  seek(t: number): Promise<void>; play(): void; pause(): void;
  frame(): CanvasImageSource; size(): [number, number];
  listen(cb: () => void): () => void; dispose(): void;
}

abstract class Base {
  protected subs = new Set<() => void>();
  listen(cb: () => void) { this.subs.add(cb); return () => { this.subs.delete(cb); }; }
  protected emit = () => this.subs.forEach((s) => s());
}

export class VideoSource extends Base implements Source {
  el: HTMLVideoElement; demo = false;
  private raf = 0; private url: string;
  private constructor(readonly file: File) {
    super();
    this.url = URL.createObjectURL(file);
    this.el = document.createElement('video');
    Object.assign(this.el, { muted: true, playsInline: true, preload: 'auto', src: this.url });
    const loop = () => { this.emit(); if (!this.el.paused) this.raf = requestAnimationFrame(loop); };
    this.el.onplay = loop; this.el.onpause = this.emit; this.el.onseeked = this.emit;
  }
  static open(file: File): Promise<VideoSource> {
    const s = new VideoSource(file);
    return new Promise((ok, no) => {
      const bad = () => { s.dispose(); no(new Error('unsupported')); };
      const wait = setTimeout(bad, 20000);
      s.el.onerror = () => { clearTimeout(wait); bad(); };
      s.el.onloadeddata = () => {
        clearTimeout(wait);
        // Sound-only playback is what browsers do with a picture format they cannot read.
        if (!s.el.videoWidth || !Number.isFinite(s.el.duration)) return bad();
        s.el.onerror = null; s.el.onloadeddata = null; ok(s);
      };
    });
  }
  get duration() { return this.el.duration; }
  get aspect() { return this.el.videoWidth / this.el.videoHeight; }
  get time() { return this.el.currentTime; }
  get playing() { return !this.el.paused; }
  get rate() { return this.el.playbackRate; }
  set rate(r) { this.el.playbackRate = r; this.emit(); }
  play() { void this.el.play().catch(() => undefined); }
  pause() { this.el.pause(); }
  seek(t: number) {
    const to = Math.max(0, Math.min(this.duration - 0.01, t));
    if (Math.abs(to - this.el.currentTime) < 1e-4 && this.el.readyState >= 2) return Promise.resolve();
    return new Promise<void>((ok) => {
      const done = () => { clearTimeout(w); this.el.removeEventListener('seeked', done); ok(); };
      const w = setTimeout(done, 4000);
      this.el.addEventListener('seeked', done); this.el.currentTime = to;
    });
  }
  frame() { return this.el; }
  size(): [number, number] { return [this.el.videoWidth, this.el.videoHeight]; }
  dispose() { cancelAnimationFrame(this.raf); this.el.pause(); this.el.removeAttribute('src'); this.el.load(); URL.revokeObjectURL(this.url); }
}

export class DemoSource extends Base implements Source {
  el = document.createElement('canvas'); demo = true; aspect = 16 / 9; duration: number; playing = false; rate = 1;
  private t = 0; private raf = 0; private last = 0;
  constructor(private index: number) {
    super();
    this.el.width = 1280; this.el.height = 720; this.duration = demoGames()[index].duration;
    this.draw();
  }
  get time() { return this.t; }
  private draw() {
    const plays = demoGames()[this.index].plays;
    const p = plays.find((q) => this.t < q.end + 0.75) ?? plays[plays.length - 1];
    drawDemo(this.el.getContext('2d')!, p, DEMO_CAMS[camFor(p)], this.t);
  }
  private loop = (now: number) => {
    if (!this.playing) return;
    this.t = Math.min(this.duration, this.t + ((now - this.last) / 1000) * this.rate); this.last = now;
    if (this.t >= this.duration) this.playing = false;
    this.draw(); this.emit(); this.raf = requestAnimationFrame(this.loop);
  };
  play() { if (this.playing) return; this.playing = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.emit(); }
  async seek(t: number) { this.t = Math.max(0, Math.min(this.duration, t)); this.draw(); this.emit(); }
  frame() { return this.el; }
  size(): [number, number] { return [1280, 720]; }
  dispose() { this.pause(); }
}

const open = new Map<string, Source>();
const waiting = new Set<() => void>();
export const setSource = (gameId: string, s: Source | null) => {
  open.get(gameId)?.dispose();
  if (s) open.set(gameId, s); else open.delete(gameId);
  waiting.forEach((w) => w());
};
export function useSource(gameId?: string, demo?: number): Source | null {
  const [, set] = useState(0);
  useEffect(() => { const w = () => set((n) => n + 1); waiting.add(w); return () => { waiting.delete(w); }; }, []);
  if (!gameId) return null;
  if (demo !== undefined && !open.has(gameId)) open.set(gameId, new DemoSource(demo));
  return open.get(gameId) ?? null;
}
export function useTime(s: Source | null): number {
  const [, set] = useState(0);
  useEffect(() => s?.listen(() => set((n) => n + 1)), [s]);
  return s?.time ?? 0;
}

const FRAME = 1 / 30;
export const step = (s: Source, frames: number) => { s.pause(); return s.seek(s.time + frames * FRAME); };
export function still(s: Source, width = 560): string {
  const c = document.createElement('canvas'); c.width = width; c.height = Math.round(width / s.aspect);
  c.getContext('2d')!.drawImage(s.frame(), 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
