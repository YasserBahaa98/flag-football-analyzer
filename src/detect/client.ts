import { CHECK_H, CHECK_W, cameraShift, MOVED, toGray, type Gray } from '../core/camera';
import { onField, type FieldMap } from '../core/homography';
import { colorGap, Tracker, twoTeams, type Det } from '../core/tracker';
import { uid, type Field, type Play, type Side, type Track } from '../core/types';
import type { Source } from '../ui/source';
import type { Box, WorkerReply, WorkerRequest } from './worker';

const HUB = 'https://huggingface.co/onnx-community/rfdetr_small-ONNX/resolve/main/onnx/';
const local = import.meta.env.VITE_MODEL_URL as string | undefined;
export const MODEL_URLS = { cpu: local ?? `${HUB}model_quantized.onnx`, gpu: local ?? `${HUB}model_fp16.onnx` };

let worker: Worker | null = null;
let engine: { engine: 'gpu' | 'cpu'; threads: number } | null = null;
export const getEngine = () => engine;

export type Progress = { stage: 'model' | 'frames'; done: number; total: number; left?: number };

function ask(w: Worker, msg: WorkerRequest, transfer: Transferable[], signal: AbortSignal, onProgress?: (p: Extract<WorkerReply, { type: 'progress' }>) => void) {
  return new Promise<WorkerReply>((ok, no) => {
    const stop = () => { w.terminate(); worker = null; engine = null; no(new DOMException('Stopped', 'AbortError')); };
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    const end = (f: () => void) => { signal.removeEventListener('abort', stop); f(); };
    w.onerror = (e) => end(() => { worker = null; engine = null; no(new Error(e.message || 'AI tracking could not start in this browser')); });
    w.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') onProgress?.(data);
      else if (data.type === 'error') end(() => no(new Error(data.message)));
      else end(() => ok(data));
    };
    w.postMessage(msg, transfer);
  });
}

export async function ready(signal: AbortSignal, onProgress: (p: Progress) => void) {
  if (worker && engine) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const r = await ask(worker, { type: 'load', modelUrls: MODEL_URLS }, [], signal, (p) => onProgress({ stage: 'model', done: p.loaded, total: p.total }));
  if (r.type === 'ready') engine = { engine: r.engine, threads: r.threads };
  return worker;
}

export function grayFrame(s: Source): Gray {
  const c = new OffscreenCanvas(CHECK_W, CHECK_H).getContext('2d', { willReadFrequently: true })!;
  c.drawImage(s.frame(), 0, 0, CHECK_W, CHECK_H);
  return toGray(c.getImageData(0, 0, CHECK_W, CHECK_H).data, CHECK_W, CHECK_H);
}
export const packGray = (g: Gray) => { let s = ''; for (const b of g.d) s += String.fromCharCode(b); return btoa(s); };
export const unpackGray = (s: string): Gray => ({ w: CHECK_W, h: CHECK_H, d: Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) });

/** Did the camera move during this play, or since the field was mapped? */
export async function cameraMoved(s: Source, play: Play, ref?: string): Promise<boolean> {
  const back = s.time;
  s.pause();
  let first = ref ? unpackGray(ref) : null, bad = 0;
  const looks = 6;
  for (let i = 0; i < looks; i++) {
    await s.seek(play.start + ((play.end - play.start) * i) / (looks - 1));
    const g = grayFrame(s);
    if (!first) { first = g; continue; }
    const r = cameraShift(first, g);
    if (r.lost || r.shift > MOVED) bad++;
  }
  await s.seek(back);
  return bad >= 2;
}

/** The part of the picture that holds the field, so far-away players look bigger to the AI. */
export function fieldCrop(map: FieldMap | null, f: Field): { x: number; y: number; w: number; h: number } {
  const all = { x: 0, y: 0, w: 1, h: 1 };
  if (!map) return all;
  const pts = [];
  for (let i = 0; i <= 14; i++) for (let j = 0; j <= 5; j++) {
    const q = map.toImage({ x: (f.length * i) / 14, y: (f.width * j) / 5 }), back = map.toField(q);
    if (Math.hypot(back.x - (f.length * i) / 14, back.y - (f.width * j) / 5) < 0.5 && q.x > -0.02 && q.x < 1.02 && q.y > 0 && q.y < 1.05) pts.push(q);
  }
  if (pts.length < 4) return all;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs) - 0.03), x1 = Math.min(1, Math.max(...xs) + 0.03);
  const y0 = Math.max(0, Math.min(...ys) - 0.16), y1 = Math.min(1, Math.max(...ys) + 0.03);
  return x1 - x0 < 0.3 || y1 - y0 < 0.15 ? all : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function shirt(px: Uint8ClampedArray, b: Box): [number, number, number] {
  const s = [0, 0, 0]; let n = 0;
  for (let fy = 0.2; fy <= 0.42; fy += 0.04) for (let fx = 0.32; fx <= 0.68; fx += 0.06) {
    const x = Math.round((b.x + b.w * fx) * 512), y = Math.round((b.y + b.h * fy) * 512), i = (y * 512 + x) * 4;
    if (x < 0 || y < 0 || x > 511 || y > 511) continue;
    s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; n++;
  }
  return n ? [s[0] / n, s[1] / n, s[2] / n] : [128, 128, 128];
}

/** People in one part of the picture, in fractions of the whole picture. */
export async function peopleIn(s: Source, crop: { x: number; y: number; w: number; h: number }, ctx: OffscreenCanvasRenderingContext2D, signal: AbortSignal): Promise<Det[]> {
  const w = await ready(signal, () => undefined), [vw, vh] = s.size();
  ctx.drawImage(s.frame(), crop.x * vw, crop.y * vh, crop.w * vw, crop.h * vh, 0, 0, 512, 512);
  const img = ctx.getImageData(0, 0, 512, 512), copy = img.data.slice().buffer, r = await ask(w, { type: 'detect', id: 0, pixels: copy, threshold: 0.2 }, [copy], signal);
  return r.type === 'boxes' ? r.boxes.map((b) => ({ x: crop.x + b.x * crop.w, y: crop.y + b.y * crop.h, w: b.w * crop.w, h: b.h * crop.h, score: b.score, color: shirt(img.data, b) })) : [];
}

export type Shirts = { us?: [number, number, number]; them?: [number, number, number] };

export async function suggestTracks(o: {
  source: Source; play: Play; map: FieldMap | null; field: Field; shirts: Shirts; signal: AbortSignal; onProgress: (p: Progress) => void;
}): Promise<{ tracks: Track[]; seen: number; dropped: number; msPerFrame: number }> {
  const { source: s, play, map } = o;
  s.pause();
  const back = s.time, w = await ready(o.signal, o.onProgress);
  const hz = engine?.engine === 'gpu' ? 12 : 8, n = Math.max(2, Math.ceil((play.end - play.start) * hz));
  const crop = fieldCrop(map, o.field), [vw, vh] = s.size();
  const ctx = new OffscreenCanvas(512, 512).getContext('2d', { willReadFrequently: true })!;
  const tracker = new Tracker(s.aspect), began = performance.now();
  for (let i = 0; i < n; i++) {
    const t = play.start + i / hz;
    await s.seek(t);
    ctx.drawImage(s.frame(), crop.x * vw, crop.y * vh, crop.w * vw, crop.h * vh, 0, 0, 512, 512);
    const img = ctx.getImageData(0, 0, 512, 512), copy = img.data.slice().buffer;
    const r = await ask(w, { type: 'detect', id: i, pixels: copy, threshold: 0.2 }, [copy], o.signal);
    if (r.type !== 'boxes') continue;
    const dets: Det[] = r.boxes.map((b) => ({ x: crop.x + b.x * crop.w, y: crop.y + b.y * crop.h, w: b.w * crop.w, h: b.h * crop.h, score: b.score, color: shirt(img.data, b) }))
      .filter((d) => !map || onField(map.toField({ x: d.x + d.w / 2, y: d.y + d.h }), o.field, 2.5));
    tracker.update(t, dets);
    const el = performance.now() - began;
    o.onProgress({ stage: 'frames', done: i + 1, total: n, left: (el / (i + 1)) * (n - i - 1) / 1000 });
  }
  const msPerFrame = (performance.now() - began) / n;
  await s.seek(back);
  const raw = tracker.finish();
  // Someone standing still on the edge the whole time is more likely a coach or referee.
  const keep = raw.filter((r) => {
    if (!map) return true;
    const f = r.points.map((p) => map.toField(p)), inside = f.filter((p) => onField(p, o.field, 0.5)).length / f.length;
    return inside > 0.6;
  });
  const team = twoTeams(keep.map((k) => k.color));
  const mean = (g: 0 | 1) => { const l = keep.filter((_, i) => team[i] === g).map((k) => k.color!); return l.length ? [0, 1, 2].map((c) => l.reduce((a, b) => a + b[c], 0) / l.length) : undefined; };
  const a = mean(0), b = mean(1);
  let us: 0 | 1 = 0;
  if (a && b && (o.shirts.us || o.shirts.them)) {
    const straight = colorGap(a, o.shirts.us) + colorGap(b, o.shirts.them), swapped = colorGap(b, o.shirts.us) + colorGap(a, o.shirts.them);
    us = straight <= swapped ? 0 : 1;
  }
  const tracks = keep.map((k, i): Track => ({
    id: uid(), side: team[i] === undefined ? undefined : ((team[i] === us ? 'us' : 'them') as Side), color: k.color,
    points: k.points.map((p) => ({ t: p.t, x: p.x, y: p.y, by: 'ai' as const })),
  }));
  return { tracks, seen: raw.length, dropped: raw.length - keep.length, msPerFrame };
}
