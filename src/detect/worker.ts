/// <reference lib="webworker" />
// Runs RF-DETR off the main thread so the page stays responsive.
import type * as Ort from 'onnxruntime-web';
import checkUrl from './check.webp?url';
import { repairHalf } from './half';
import { agree, CHECK, shirt, SIZE, type Box, type Person } from './boxes';

const PERSON = 1; // COCO category id used by this export

export type ModelUrls = Record<'half' | 'full' | 'cpu', string>;
export type Engine = { engine: 'gpu' | 'cpu'; model: keyof ModelUrls; threads: number; /** How many of these work side by side. */ copies: number; batch: number; card: string; ms: number; notes: string[] };
export type WorkerRequest =
  | { type: 'load'; modelUrls: ModelUrls; forceCpu?: boolean }
  | { type: 'detect'; id: number; pictures: ArrayBuffer[]; threshold: number };
export type WorkerReply =
  | { type: 'progress'; loaded: number; total: number }
  | ({ type: 'ready' } & Engine)
  | { type: 'people'; id: number; people: Person[][]; ms: number }
  | { type: 'error'; id?: number; message: string };

let ort: typeof Ort;
let session: Ort.InferenceSession | null = null;
let batch = 1;
const reply = (m: WorkerReply) => postMessage(m);

async function download(url: string): Promise<Uint8Array> {
  const cache = await caches.open('ffa-model-v1').catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Model download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    reply({ type: 'progress', loaded, total });
  }
  const all = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  await cache?.put(url, new Response(all)).catch(() => undefined);
  return all;
}

// Every colour value is looked up instead of worked out again for each of 786,000 numbers per picture.
const TABLE = [[0.485, 0.229], [0.456, 0.224], [0.406, 0.225]].map(([mean, dev]) => Float32Array.from({ length: 256 }, (_, v) => (v / 255 - mean) / dev));
function prepare(pictures: Uint8ClampedArray[]): Float32Array {
  const n = SIZE * SIZE, input = new Float32Array(n * 3 * pictures.length), [R, G, B] = TABLE;
  pictures.forEach((px, k) => { for (let i = 0, j = 0, r = k * n * 3, g = r + n, b = g + n; i < n; i++, j += 4) { input[r + i] = R[px[j]]; input[g + i] = G[px[j + 1]]; input[b + i] = B[px[j + 2]]; } });
  return input;
}
async function infer(s: Ort.InferenceSession, input: Float32Array, count: number, threshold: number): Promise<Box[][]> {
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [count, 3, SIZE, SIZE]) });
  const tensors = Object.values(out), boxT = tensors.find((t) => t.dims[2] === 4)!, logitT = tensors.find((t) => t !== boxT)!;
  const [, queries, classes] = logitT.dims, logits = logitT.data as Float32Array, b = boxT.data as Float32Array;
  return Array.from({ length: count }, (_, k) => {
    const boxes: Box[] = [];
    for (let q = k * queries; q < (k + 1) * queries; q++) {
      const score = 1 / (1 + Math.exp(-logits[q * classes + PERSON]));
      if (!(score >= threshold)) continue;
      const [cx, cy, w, h] = [b[q * 4], b[q * 4 + 1], b[q * 4 + 2], b[q * 4 + 3]];
      boxes.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
    }
    return boxes;
  });
}

let known: Uint8ClampedArray | null = null;
/** Looks at a picture with known people in it. An engine that gets it wrong is not used, whatever the reason. */
async function trial(s: Ort.InferenceSession, count: number): Promise<{ ok: boolean; found: string; ms: number }> {
  if (!known) { const c = new OffscreenCanvas(SIZE, SIZE).getContext('2d')!; c.drawImage(await createImageBitmap(await (await fetch(checkUrl)).blob()), 0, 0, SIZE, SIZE); known = c.getImageData(0, 0, SIZE, SIZE).data; }
  const input = prepare(Array(count).fill(known)); await infer(s, input, count, 0.5);
  const t0 = performance.now(), seen = await infer(s, input, count, 0.35), ms = (performance.now() - t0) / count, hits = seen.map((b) => agree(CHECK, b));
  return { ok: Math.min(...hits) >= CHECK.length - 1 && Math.max(...seen.map((b) => b.length)) <= CHECK.length + 8, found: `${Math.min(...hits)}/${CHECK.length}`, ms };
}

type Adapter = { features: Set<string>; info?: { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean } };
async function load(req: Extract<WorkerRequest, { type: 'load' }>) {
  const notes: string[] = [], gpu = (navigator as { gpu?: { requestAdapter(o?: object): Promise<Adapter | null> } }).gpu;
  const adapter = req.forceCpu ? null : await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null), info = adapter?.info, card = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ');
  if (!adapter) notes.push(gpu ? 'no graphics card offered' : 'browser has no WebGPU');
  else if (info?.isFallbackAdapter || info?.architecture === 'swiftshader') notes.push('the graphics card is only imitated');
  else {
    ort = await import('onnxruntime-web/webgpu'); ort.env.webgpu.powerPreference = 'high-performance';
    for (const model of adapter.features.has('shader-f16') ? ['half', 'full'] as const : ['full'] as const) {
      let s: Ort.InferenceSession | null = null;
      try {
        const file = await download(req.modelUrls[model]); if (model === 'half' && !repairHalf(file)) throw new Error('the AI file has changed');
        s = await ort.InferenceSession.create(file, { executionProviders: ['webgpu'], freeDimensionOverrides: { batch_size: 2, height: SIZE, width: SIZE } });
        const t = await trial(s, 2); notes.push(`${model} on graphics card: ${t.found}, ${t.ms.toFixed(0)} ms`);
        if (t.ok) { session = s; batch = 2; return reply({ type: 'ready', engine: 'gpu', model, threads: 1, copies: 1, batch, card, ms: t.ms, notes }); }
      } catch (e) { notes.push(`${model} on graphics card failed: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`); }
      await s?.release().catch(() => undefined);
    }
    console.warn('The graphics card could not be used', notes);
  }
  ort = await import('onnxruntime-web/wasm');
  // Two AIs with half the cores each get through more pictures than one with all of them. The answers are the same.
  const cores = navigator.hardwareConcurrency, many = self.crossOriginIsolated, copies = many && cores >= 4 ? 2 : 1, threads = !many ? 1 : copies > 1 ? Math.min(8, cores >> 1) : Math.max(1, cores - 1);
  ort.env.wasm.numThreads = threads;
  // This version adjusts itself to each picture, so two at once would change its answers.
  session = await ort.InferenceSession.create(await download(req.modelUrls.cpu), { executionProviders: ['wasm'], freeDimensionOverrides: { batch_size: 1, height: SIZE, width: SIZE } }); batch = 1;
  const t = await trial(session, 1); notes.push(`processor: ${t.found}, ${t.ms.toFixed(0)} ms`); if (!t.ok) throw new Error('The AI gave wrong answers on the test picture');
  reply({ type: 'ready', engine: 'cpu', model: 'cpu', threads, copies, batch, card, ms: t.ms, notes });
}

let turn: Promise<unknown> = Promise.resolve();
async function detect(req: Extract<WorkerRequest, { type: 'detect' }>) {
  const s = session; if (!s) throw new Error('Model is not loaded');
  // The next pictures are prepared while the graphics card is still busy with the last ones.
  const pictures = req.pictures.map((p) => new Uint8ClampedArray(p)), parts: { px: Uint8ClampedArray[]; input: Float32Array }[] = [];
  for (let i = 0; i < pictures.length; i += batch) { const px = pictures.slice(i, i + batch), full = [...px]; while (full.length < batch) full.push(px[0]); parts.push({ px, input: prepare(full) }); }
  const mine = turn.then(async () => { const t0 = performance.now(), out: Box[][] = []; for (const p of parts) out.push(...(await infer(s, p.input, batch, req.threshold)).slice(0, p.px.length)); return { out, ms: performance.now() - t0 }; });
  turn = mine.catch(() => undefined); const { out, ms } = await mine;
  reply({ type: 'people', id: req.id, people: out.map((boxes, i) => boxes.map((b) => ({ ...b, color: shirt(pictures[i], b) }))), ms });
}

onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') await load(data);
    else await detect(data);
  } catch (e) {
    reply({ type: 'error', id: data.type === 'detect' ? data.id : undefined, message: e instanceof Error ? e.message : String(e) });
  }
};
