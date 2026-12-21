/// <reference lib="webworker" />
// Runs RF-DETR off the main thread so the page stays responsive.
import type * as Ort from 'onnxruntime-web';

const SIZE = 512;
const PERSON = 1; // COCO category id used by this export

export type Box = { x: number; y: number; w: number; h: number; score: number };
export type WorkerRequest =
  | { type: 'load'; modelUrls: Record<'gpu' | 'cpu', string>; forceCpu?: boolean }
  | { type: 'detect'; id: number; pixels: ArrayBuffer; threshold: number };
export type WorkerReply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; engine: 'gpu' | 'cpu'; threads: number }
  | { type: 'boxes'; id: number; boxes: Box[]; ms: number }
  | { type: 'error'; id?: number; message: string };

let ort: typeof Ort;
let session: Ort.InferenceSession | null = null;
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

async function load(req: Extract<WorkerRequest, { type: 'load' }>) {
  const adapter = req.forceCpu ? null
    : await (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null);
  if (adapter) {
    try {
      ort = await import('onnxruntime-web/webgpu');
      session = await ort.InferenceSession.create(await download(req.modelUrls.gpu), { executionProviders: ['webgpu'] });
      return reply({ type: 'ready', engine: 'gpu', threads: 1 });
    } catch (e) { console.warn('Graphics processor could not be used, falling back', e); }
  }
  ort = await import('onnxruntime-web/wasm');
  const threads = self.crossOriginIsolated ? Math.min(8, Math.max(1, navigator.hardwareConcurrency - 1)) : 1;
  ort.env.wasm.numThreads = threads;
  session = await ort.InferenceSession.create(await download(req.modelUrls.cpu), { executionProviders: ['wasm'] });
  reply({ type: 'ready', engine: 'cpu', threads });
}

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

async function detect(req: Extract<WorkerRequest, { type: 'detect' }>) {
  if (!session) throw new Error('Model is not loaded');
  const rgba = new Uint8ClampedArray(req.pixels);
  const n = SIZE * SIZE;
  const input = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) input[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const t0 = performance.now();
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const ms = performance.now() - t0;
  const tensors = Object.values(out);
  const boxT = tensors.find((t) => t.dims[2] === 4)!;
  const logitT = tensors.find((t) => t !== boxT)!;
  const classes = logitT.dims[2];
  const logits = logitT.data as Float32Array;
  const b = boxT.data as Float32Array;
  const boxes: Box[] = [];
  for (let q = 0; q < logitT.dims[1]; q++) {
    const score = 1 / (1 + Math.exp(-logits[q * classes + PERSON]));
    if (score < req.threshold) continue;
    const [cx, cy, w, h] = [b[q * 4], b[q * 4 + 1], b[q * 4 + 2], b[q * 4 + 3]];
    boxes.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
  }
  reply({ type: 'boxes', id: req.id, boxes, ms });
}

onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') await load(data);
    else await detect(data);
  } catch (e) {
    reply({ type: 'error', id: data.type === 'detect' ? data.id : undefined, message: e instanceof Error ? e.message : String(e) });
  }
};
