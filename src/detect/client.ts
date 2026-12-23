import { care, LEAVE, mayUseCard, REST, strike } from '../core/care';
import { CHECK_H, CHECK_W, cameraShift, MOVED, toGray, type Gray } from '../core/camera';
import { onField, type FieldMap } from '../core/homography';
import { colorGap, Tracker, twoTeams, type Det } from '../core/tracker';
import { uid, type Field, type Play, type Side, type Track } from '../core/types';
import type { Source } from '../ui/source';
import { SIZE, type Person } from './boxes';
import type { Engine, ModelUrls, WorkerReply, WorkerRequest } from './worker';

const HUB = 'https://huggingface.co/onnx-community/rfdetr_small-ONNX/resolve/main/onnx/';
const local = import.meta.env.VITE_MODEL_URL as string | undefined;
/** Half: for most graphics cards. Full: for graphics cards without half precision. */
export const MODEL_URLS: ModelUrls = { cpu: local ?? `${HUB}model_quantized.onnx`, half: `${HUB}model_fp16.onnx`, full: `${HUB}model.onnx` };

type Hand = { w: Worker; busy: number };
let hands: Hand[] = [], engine: Engine | null = null, starting: Promise<void> | null = null, next = 1;
/** After a failure on the graphics card, only the usual way of running is used. */
let careful = false;
type Wait = { ok: (r: Extract<WorkerReply, { type: 'people' }>) => void; no: (e: Error) => void };
const waits = new Map<number, Wait>(), hears = new Set<(p: Progress) => void>();
export const getEngine = () => engine;

export type Progress = { stage: 'model' | 'frames'; done: number; total: number; left?: number };

function drop(e: Error) { hands.forEach((h) => h.w.terminate()); hands = []; engine = null; starting = null; const l = [...waits.values()]; waits.clear(); l.forEach((w) => w.no(e)); }
const stopped = () => new DOMException('Stopped', 'AbortError');

/** Starts one AI. The first one that fails takes everything down; a helper that fails is only left out. */
function hire(helper: boolean): Promise<Engine> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), hand: Hand = { w, busy: 0 }, key = helper ? -1 : 0; let up = false; if (!helper) hands = [hand];
    const fail = (e: Error) => { waits.delete(key); no(e); if (helper && !up) w.terminate(); else if (hands.includes(hand)) { if (!helper && /graphics card/.test(e.message)) strike(); drop(e); } };
    waits.set(key, { ok: () => undefined, no });
    w.onerror = (e) => fail(new Error(e.message || 'AI tracking could not start in this browser'));
    w.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') { if (!helper) hears.forEach((h) => h({ stage: 'model', done: data.loaded, total: data.total })); }
      else if (data.type === 'ready') { const { type, ...e } = data; up = true; waits.delete(key); if (e.upset) strike(); if (helper) { if (!hands.length) return w.terminate(); hands.push(hand); } ok(e); }
      else if (data.type === 'error' && data.id === undefined) fail(new Error(data.message));
      // An engine that failed once is not used again. The next look starts a new one.
      else if (data.type === 'error') { careful = true; if (engine?.engine === 'gpu') strike(); drop(new Error(data.message)); }
      else { const q = waits.get(data.id); waits.delete(data.id); q?.ok(data); }
    };
    w.postMessage({ type: 'load', modelUrls: MODEL_URLS, forceCpu: helper || !mayUseCard(), plain: careful, rest: REST[care()] } satisfies WorkerRequest);
  });
}

/** What the graphics card was allowed to do when the AI was started. */
let terms: string | null = null;
let users = 0, leave: ReturnType<typeof setTimeout> | undefined;
/** Someone is going to use the AI. The answer gives it back: shortly after the last one is done, the AI leaves the graphics card and the memory. */
export function hold(): () => void {
  users++; clearTimeout(leave); let given = false;
  return () => { if (given) return; given = true; if (--users) return; clearTimeout(leave); leave = setTimeout(() => { if (!users && hands.length) drop(stopped()); }, LEAVE); };
}

/** Loads the AI once; everyone who asks shares it. Stopping while it loads shuts it down, unless someone else is waiting for it too. */
export async function ready(signal: AbortSignal, onProgress: (p: Progress) => void): Promise<void> {
  if (signal.aborted) throw stopped();
  // The choice may have changed since the AI was started, or the card may have failed elsewhere. Someone else's search is not cut off for that.
  if (hands.length && engine && users <= 1 && engine.engine === 'gpu' && (terms !== care() || !mayUseCard())) drop(stopped());
  if (hands.length && engine) return;
  hears.add(onProgress);
  starting ??= (async () => {
    terms = care();
    const e = await hire(false).catch((e: Error) => { if (careful || e.name === 'AbortError') throw e; careful = true; return hire(false); });
    // The second one uses the file the first one has just stored. Without it, the first one still does all the work.
    if (e.copies > 1) await hire(true).catch(() => { e.copies = 1; }); if (!hands.length) throw stopped();
    engine = e;
  })();
  let quit!: () => void; const gone = new Promise<never>((_, no) => { quit = () => { if (hears.size <= 1) drop(stopped()); no(stopped()); }; }); gone.catch(() => undefined); signal.addEventListener('abort', quit, { once: true });
  try { await Promise.race([starting, gone]); } finally { signal.removeEventListener('abort', quit); hears.delete(onProgress); }
}

/** People in some 512 x 512 pictures, in fractions of each picture. Several calls may wait at once. Stopping gives up only this call: another game may be using the same AI. */
export async function lookAt(pictures: ArrayBuffer[], signal: AbortSignal): Promise<{ people: Person[][]; ms: number }> {
  if (!hands.length || !engine || signal.aborted) throw stopped();
  // The graphics card takes the pictures together; side by side, each AI takes one at a time.
  const parts = hands.length > 1 ? pictures.map((p) => [p]) : [pictures], mine: number[] = [], quit = () => mine.forEach((id) => { const q = waits.get(id); waits.delete(id); q?.no(stopped()); }); signal.addEventListener('abort', quit, { once: true });
  try {
    const out = await Promise.all(parts.map((part) => new Promise<Extract<WorkerReply, { type: 'people' }>>((ok, no) => {
      const id = next++, hand = hands.reduce((a, b) => (b.busy < a.busy ? b : a)); hand.busy += part.length; mine.push(id);
      waits.set(id, { ok: (r) => { hand.busy -= part.length; ok(r); }, no: (e) => { hand.busy -= part.length; no(e); } }); hand.w.postMessage({ type: 'detect', id, pictures: part, threshold: 0.2 } satisfies WorkerRequest, part);
    })));
    return { people: out.flatMap((r) => r.people), ms: out.reduce((a, r) => a + r.ms, 0) };
  } finally { signal.removeEventListener('abort', quit); }
}
export type Crop = { x: number; y: number; w: number; h: number };
/** From fractions of a crop to fractions of the whole picture. */
export const place = (c: Crop, people: Person[]): Det[] => people.map((b) => ({ x: c.x + b.x * c.w, y: c.y + b.y * c.h, w: b.w * c.w, h: b.h * c.h, score: b.score, color: b.color }));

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

export type Shirts = { us?: [number, number, number]; them?: [number, number, number] };

export async function suggestTracks(o: {
  source: Source; play: Play; map: FieldMap | null; field: Field; shirts: Shirts; signal: AbortSignal; onProgress: (p: Progress) => void;
}): Promise<{ tracks: Track[]; seen: number; dropped: number; msPerFrame: number }> {
  const { source: s, play, map } = o;
  s.pause(); const free = hold();
  try {
  const back = s.time; await ready(o.signal, o.onProgress);
  const hz = engine?.engine === 'gpu' ? 12 : 8, n = Math.max(2, Math.ceil((play.end - play.start) * hz));
  const crop = fieldCrop(map, o.field), [vw, vh] = s.size();
  const ctx = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })!;
  const tracker = new Tracker(s.aspect), began = performance.now();
  for (let i = 0; i < n; i++) {
    const t = play.start + i / hz;
    await s.seek(t);
    ctx.drawImage(s.frame(), crop.x * vw, crop.y * vh, crop.w * vw, crop.h * vh, 0, 0, SIZE, SIZE);
    const r = await lookAt([ctx.getImageData(0, 0, SIZE, SIZE).data.buffer], o.signal);
    const dets = place(crop, r.people[0])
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
  } finally { free(); }
}
