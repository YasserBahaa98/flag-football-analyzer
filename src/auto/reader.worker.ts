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
export type ReadReply = { type: 'open'; codec: string; size: [number, number]; /** The time of the first picture, and how many there are a second. */ first: number; rate: number } | { type: 'frame'; run: number; frame: Frame } | { type: 'end'; run: number } | { type: 'error'; run?: number; message: string };

const reply = (m: ReadReply, move: Transferable[] = []) => postMessage(m, move);
const canvas = (w: number, h: number) => { const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; return c; };
let sink: VideoSampleSink, first = 0, shape: Shape, full: OffscreenCanvasRenderingContext2D, small: OffscreenCanvasRenderingContext2D, big: OffscreenCanvasRenderingContext2D, ai: OffscreenCanvasRenderingContext2D, ball: OffscreenCanvasRenderingContext2D;
let run = 0, room = 0, wake: (() => void) | null = null;

async function open(file: File, s: Shape) {
  const track = await new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] }).getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('This video cannot be read directly');
  sink = new VideoSampleSink(track); first = await track.getFirstTimestamp(); shape = s; const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
  full = canvas(w, h); small = canvas(...s.small); big = canvas(...s.big); ai = canvas(s.ai, s.ai); ball = canvas(...s.ball); reply({ type: 'open', codec: String(await track.getCodec()), size: [w, h], first, rate: (await track.computePacketStats(120)).averagePacketRate });
}
function cut(v: VideoSample, want: Want, wait: number): Frame {
  // The whole picture is fetched from the decoder once; the smaller ones are made from that copy.
  const t0 = performance.now(), { width: W, height: H } = full.canvas; v.draw(full, 0, 0, W, H);
  const gray = (c: OffscreenCanvasRenderingContext2D): Gray => { const { width: w, height: h } = c.canvas; c.drawImage(full.canvas, 0, 0, w, h); return toGray(c.getImageData(0, 0, w, h).data, w, h); };
  const out: Frame = { t: want.t, at: v.timestamp, wait, draw: 0 }; if (want.small) out.small = gray(small); if (want.big) out.big = gray(big);
  if (want.ai) out.ai = shape.crops.map((c) => { ai.drawImage(full.canvas, c.x * W, c.y * H, c.w * W, c.h * H, 0, 0, shape.ai, shape.ai); return ai.getImageData(0, 0, shape.ai, shape.ai).data.buffer; });
  if (want.ball) { const { width: w, height: h } = ball.canvas; ball.drawImage(full.canvas, 0, 0, w, h); out.ball = ball.getImageData(0, 0, w, h).data.buffer; }
  out.draw = performance.now() - t0; return out;
}
async function read(id: number, wants: Want[], ahead: number) {
  run = id; room = ahead; let i = 0, t0 = performance.now();
  for await (const v of sink.samplesAtTimestamps(wants.map((w) => Math.max(first, w.t)))) {
    if (run !== id) { v?.close(); return; } if (!v) throw new Error('A picture is missing from this video');
    const f = cut(v, wants[i++], performance.now() - t0); v.close(); reply({ type: 'frame', run: id, frame: f }, [f.small?.d.buffer, f.big?.d.buffer, ...(f.ai ?? []), f.ball].filter((b): b is ArrayBuffer => !!b));
    room--; while (room <= 0 && run === id) await new Promise<void>((ok) => { wake = ok; }); if (run !== id) return; t0 = performance.now();
  }
  reply({ type: 'end', run: id });
}
onmessage = ({ data }: MessageEvent<ReadAsk>) => {
  if (data.type === 'more') { if (data.run === run) { room++; wake?.(); } return; }
  const id = data.type === 'read' ? data.run : undefined, job = data.type === 'open' ? open(data.file, data.shape) : (run = data.run, wake?.(), read(data.run, data.wants, data.ahead));
  job.catch((e) => reply({ type: 'error', run: id, message: e instanceof Error ? e.message : String(e) }));
};
