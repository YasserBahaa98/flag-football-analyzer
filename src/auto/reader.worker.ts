/// <reference lib="webworker" />
// Decodes a video from start to end and hands out only the pictures asked for, already in the sizes needed.
import { BlobSource, Input, MATROSKA, MP4, QTFF, VideoSampleSink, WEBM, type VideoSample } from 'mediabunny';
import { toGray, type Gray } from '../core/camera';
import type { Crop } from '../detect/client';

/** What to make of the picture at time t: grey at two sizes, and colour crops for the AI. */
export type Want = { t: number; small?: boolean; big?: boolean; ai?: boolean; /** In colour, for the ball AI. */ ball?: boolean };
export type Frame = { t: number; small?: Gray; big?: Gray; ai?: ArrayBuffer[]; ball?: ArrayBuffer; /** The exact time of the picture in the video, when known. */ at?: number; wait: number; draw: number };
export type Shape = { small: [number, number]; big: [number, number]; ai: number; crops: Crop[]; ball: [number, number] };
export type ReadAsk = { type: 'open'; file: File; shape: Shape } | { type: 'read'; run: number; wants: Want[]; ahead: number } | { type: 'more'; run: number };
export type ReadReply = { type: 'open'; codec: string; size: [number, number]; /** The time of the first picture, and how many there are a second. */ first: number; rate: number } | { type: 'frame'; run: number; frame: Frame } | { type: 'end'; run: number; /** How long a picture took, each way of unpacking the video that was tried. */ how?: string } | { type: 'error'; run?: number; message: string };

const reply = (m: ReadReply, move: Transferable[] = []) => postMessage(m, move);
const canvas = (w: number, h: number) => { const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; return c; };
/** Ways to unpack the video: as the browser likes, usually on the graphics card, or on the processor. While the AI works on the card, every picture fetched from it has to wait for its turn, so the processor is often much quicker. */
type Way = { name: string; sink: VideoSampleSink };
/** Pictures larger than this are made smaller as they are fetched. All that is cut from them is smaller still. */
const WIDEST = 1920;
/** The ways are timed on so many pictures each, not counting the first few. */
const RACE = 48, WARM = 12;
let ways: Way[] = [], first = 0, shape: Shape, full: OffscreenCanvasRenderingContext2D, small: OffscreenCanvasRenderingContext2D, big: OffscreenCanvasRenderingContext2D, ai: OffscreenCanvasRenderingContext2D, ball: OffscreenCanvasRenderingContext2D;
let run = 0, room = 0, wake: (() => void) | null = null;

async function open(file: File, s: Shape) {
  const track = await new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] }).getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('This video cannot be read directly');
  ways = [{ name: 'usual', sink: new VideoSampleSink(track) }]; first = await track.getFirstTimestamp(); shape = s; const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()], less = Math.min(1, WIDEST / Math.max(w, h));
  full = canvas(Math.round(w * less), Math.round(h * less)); small = canvas(...s.small); big = canvas(...s.big); ai = canvas(s.ai, s.ai); ball = canvas(...s.ball); const config = await track.getDecoderConfig(), soft = { hardwareAcceleration: 'prefer-software' } as const;
  if (config && navigator.hardwareConcurrency >= 4 && (await VideoDecoder.isConfigSupported({ ...config, ...soft }).catch(() => null))?.supported) await second({ name: 'processor', sink: new VideoSampleSink(track, soft) }, await track.computeDuration() - first);
  reply({ type: 'open', codec: String(await track.getCodec()), size: [w, h], first, rate: (await track.computePacketStats(120)).averagePacketRate });
}
/** The second way only counts when it shows the very same picture. */
async function second(way: Way, long: number) {
  try {
    for (const t of [first + 1, first + long * 0.4, first + long * 0.8]) {
      // In colour, because the shirts tell the teams apart.
      const [a, b] = await Promise.all([ways[0], way].map(async (k) => { const v = await k.sink.getSample(t); if (!v) return null; const { width: w, height: h } = small.canvas; v.draw(small, 0, 0, w, h); const at = v.timestamp; v.close(); return { at, d: small.getImageData(0, 0, w, h).data }; }));
      if (!a || !b || a.at !== b.at) return; let sum = 0, far = 0; for (let i = 0; i < a.d.length; i++) { const d = Math.abs(a.d[i] - b.d[i]); sum += d; if (d > 24) far++; } if (sum / a.d.length > 1.5 || far > a.d.length / 200) return;
    }
    ways.push(way);
  } catch { /* the usual way it is */ }
}
function cut(v: VideoSample, want: Want, wait: number): Frame {
  // The picture is fetched from the decoder once; the smaller ones are made from that copy. The crops for the AI need all of it, the others do not.
  const t0 = performance.now(), from = want.ai || full.canvas.width < ball.canvas.width ? full : ball, { width: W, height: H } = from.canvas; v.draw(from, 0, 0, W, H);
  const gray = (c: OffscreenCanvasRenderingContext2D): Gray => { const { width: w, height: h } = c.canvas; c.drawImage(from.canvas, 0, 0, w, h); return toGray(c.getImageData(0, 0, w, h).data, w, h); };
  const out: Frame = { t: want.t, at: v.timestamp, wait, draw: 0 }; if (want.small) out.small = gray(small); if (want.big) out.big = gray(big);
  if (want.ai) out.ai = shape.crops.map((c) => { ai.drawImage(from.canvas, c.x * W, c.y * H, c.w * W, c.h * H, 0, 0, shape.ai, shape.ai); return ai.getImageData(0, 0, shape.ai, shape.ai).data.buffer; });
  if (want.ball) { const { width: w, height: h } = ball.canvas; if (from !== ball) ball.drawImage(from.canvas, 0, 0, w, h); out.ball = ball.getImageData(0, 0, w, h).data.buffer; }
  out.draw = performance.now() - t0; return out;
}
/** How long each way took so far, for each kind of picture: some of them are heavier for one way than for the other. */
const took = new Map<string, { n: number; ms: number }[]>(), mean = (q: { n: number; ms: number }) => q.ms / q.n;
/** Hands out the pictures wanted. For each kind both ways are timed first, under the real load, and the quicker one does the rest. */
async function read(id: number, wants: Want[], ahead: number) {
  run = id; room = ahead; let i = 0; const q = wants[0], kind = !q ? '' : q.ball ? 'ball' : q.ai && q.small ? 'people' : q.big ? 'search' : 'few', all = took.get(kind) ?? ways.map(() => ({ n: 0, ms: 0 })); took.set(kind, all);
  while (i < wants.length) {
    const from = i, fresh = kind === 'few' || ways.length < 2 ? -1 : all.findIndex((k) => k.n < RACE), w = fresh >= 0 ? fresh : ways.length > 1 && all[1].n && mean(all[1]) < mean(all[0]) * 0.9 ? 1 : 0, end = fresh >= 0 && wants.length - i > 2 * (WARM + RACE) ? i + WARM + RACE : wants.length; let t0 = performance.now();
    try { for await (const v of ways[w].sink.samplesAtTimestamps(wants.slice(from).map((q) => Math.max(first, q.t)))) {
      if (run !== id) { v?.close(); return; } if (!v) throw new Error('A picture is missing from this video');
      const wait = performance.now() - t0, f = cut(v, wants[i++], wait); v.close(); if (i - from > WARM && all[w].n < RACE) { all[w].n++; all[w].ms += wait + f.draw; } reply({ type: 'frame', run: id, frame: f }, [f.small?.d.buffer, f.big?.d.buffer, ...(f.ai ?? []), f.ball].filter((b): b is ArrayBuffer => !!b));
      room--; while (room <= 0 && run === id) await new Promise<void>((ok) => { wake = ok; }); if (run !== id) return; t0 = performance.now(); if (i >= end) break;
    } if (i < end) throw new Error('The video ended too early'); }
    // The second way is only there to be quicker. When it fails, the usual one goes on from here.
    catch (e) { if (!w || run !== id) throw e; ways.length = 1; for (const l of took.values()) l.length = 1; }
  }
  reply({ type: 'end', run: id, how: [...took].filter(([k]) => k !== 'few').map(([k, l]) => `${k}: ${l.map((q, n) => `${ways[n].name} ${q.n ? mean(q).toFixed(1) : '-'}`).join(' or ')} ms`).join('; ') });
}
onmessage = ({ data }: MessageEvent<ReadAsk>) => {
  if (data.type === 'more') { if (data.run === run) { room++; wake?.(); } return; }
  const id = data.type === 'read' ? data.run : undefined, job = data.type === 'open' ? open(data.file, data.shape) : (run = data.run, wake?.(), read(data.run, data.wants, data.ahead));
  job.catch((e) => reply({ type: 'error', run: id, message: e instanceof Error ? e.message : String(e) }));
};
