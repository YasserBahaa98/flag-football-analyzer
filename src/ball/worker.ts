/// <reference lib="webworker" />
// Looks for the ball in every picture of a play. It sees three pictures at once, lined up so that only what moves by itself has moved.
import type * as Ort from 'onnxruntime-web';
import { Card, gaveUp, HEAVY } from '../core/care';
import type { Gray } from '../core/camera';
import { Finder, type Seen } from './finder';
import { peaks, sample } from './spots';

export type BallAsk = { type: 'load'; url: string; size: [number, number]; card: boolean; rest: number; /** Only for the test on an imitated graphics card, which is slow: the longest one look may take there. */ heavy?: number } | { type: 'picture'; run: number; t: number; px: ArrayBuffer; small: Gray; mine: boolean } | { type: 'end'; run: number };
export type BallReply = { type: 'ready'; engine: 'gpu' | 'cpu'; ms: number; note: string; /** The graphics card or its driver gave up while it was tried out. */ upset?: boolean } | { type: 'took'; ms: number } | { type: 'spots'; run: number; looks: Seen[] } | { type: 'error'; message: string };
const reply = (m: BallReply) => postMessage(m), words = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

let card: Card | null = null, ort: typeof Ort, net: Ort.InferenceSession | null = null, size: [number, number] = [1280, 720];
async function look(px: Int32Array, w: number, h: number) { const run = () => net!.run({ px: new ort.Tensor('int32', px, [3, h, w]) }), out = await (card ? card.use(run, 60000) : run()); return peaks(Object.values(out)[0].data as Float32Array, w >> 1, h >> 1); }
/** A made-up scene with a known answer. An engine that gets it wrong is not used, whatever the reason. */
async function trial(): Promise<{ ok: boolean; ms: number; found: string }> {
  const [w, h] = size, px = sample(w, h); await look(px, w, h); const t0 = performance.now(), l = await look(px, w, h), ms = performance.now() - t0, b = l[0];
  return { ok: !!b && Math.hypot((b.x - 0.5) * w, (b.y - 0.5) * h) < 5 && b.s > 0.5 && !(l[1]?.s > b.s * 0.7), ms, found: b ? `${(b.x * w).toFixed(0)},${(b.y * h).toFixed(0)} ${b.s.toFixed(2)}` : 'nothing' };
}
async function load(q: Extract<BallAsk, { type: 'load' }>) {
  size = q.size; let upset = false; const [w, h] = size, notes: string[] = [], file = new Uint8Array(await (await fetch(q.url)).arrayBuffer()), freeDimensionOverrides = { height: h, width: w };
  if (q.card) {
    const line = new Card(q.rest); let seen: unknown;
    // The engine once read the first layer wrongly in its usual memory layout, on every card. The AI file avoids that now; the other layout is there in case something like it happens again.
    for (const [name, way] of [['graphics card', 'webgpu'], ['graphics card, other layout', { name: 'webgpu', preferredLayout: 'NCHW' }]] as const) {
      try {
        ort = await import('onnxruntime-web/webgpu'); ort.env.webgpu.powerPreference = 'high-performance';
        // Setting up and trying out is one turn on the card. Its rest comes afterwards and is not part of the time measured.
        const t = await line.use(async () => { net = await ort.InferenceSession.create(file, { executionProviders: [way], freeDimensionOverrides }); const dev = await ort.env.webgpu.device as unknown as { lost: Promise<object> }; if (dev && dev !== seen) { seen = dev; line.watch(dev); } return trial(); }, 60000), heavy = t.ms > (q.heavy ?? HEAVY); notes.push(`${name}: ${t.found}, ${t.ms.toFixed(1)} ms${heavy ? ', too slow in one go' : ''}`); if (t.ok && !heavy) { card = line; return reply({ type: 'ready', engine: 'gpu', ms: t.ms, note: notes.join('; ') }); }
      } catch (e) { notes.push(`${name} failed: ${words(e)}`); upset = gaveUp(e); }
      const old = net as Ort.InferenceSession | null; net = null; if (upset) break; if (old) await line.use(() => old.release()).catch(() => undefined);
    }
  }
  ort = await import('onnxruntime-web/wasm'); ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency >> 1)) : 1; net = await ort.InferenceSession.create(file, { executionProviders: ['wasm'], freeDimensionOverrides });
  const t = await trial(); notes.push(`processor: ${t.found}, ${t.ms.toFixed(0)} ms`); if (!t.ok) throw new Error(notes.join('; ')); reply({ type: 'ready', engine: 'cpu', ms: t.ms, note: notes.join('; '), upset });
}

const runs = new Map<number, Finder>(); let last: Promise<unknown> = Promise.resolve();
/** One look at a time; meanwhile the next pictures are being lined up. */
const inTurn = (px: Int32Array, w: number, h: number) => { const p = last.then(() => look(px, w, h)); last = p.catch(() => undefined); return p; };
onmessage = async ({ data: q }: MessageEvent<BallAsk>) => {
  try {
    if (q.type === 'load') return await load(q);
    if (q.type === 'picture') { let f = runs.get(q.run); if (!f) runs.set(q.run, f = new Finder(inTurn, size)); const t0 = performance.now(), job = f.add(q.t, new Int32Array(q.px), q.small, q.mine), ms = performance.now() - t0; await job; return reply({ type: 'took', ms }); }
    const f = runs.get(q.run); runs.delete(q.run); reply({ type: 'spots', run: q.run, looks: f ? await f.end() : [] });
  } catch (e) { reply({ type: 'error', message: words(e) }); }
};
