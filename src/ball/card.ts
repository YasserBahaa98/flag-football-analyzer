// Looks for the ball on the graphics card. The three pictures are laid on top of each other there as well, so each picture is sent over only once,
// and the steps of the AI are worked out once and then replayed.
import type * as Ort from 'onnxruntime-web';
import { recorded, type Buf, type Device } from '../detect/card';
import type { Trio } from './finder';
import type { Bend } from './plane';
import { bends, lay, type Picture } from './spots';

type Pass = { setPipeline(p: unknown): void; setBindGroup(i: number, g: unknown): void; dispatchWorkgroups(x: number, y: number): void; end(): void };
type Encoder = ReturnType<Device['createCommandEncoder']> & { beginComputePass(): Pass };
type Gpu = Omit<Device, 'createCommandEncoder'> & { createCommandEncoder(): Encoder; createShaderModule(o: { code: string }): unknown; createComputePipeline(o: object): { getBindGroupLayout(i: number): unknown }; createBindGroup(o: object): unknown };
const STORE = 128 | 8 | 4, READ = 1 | 8, NOTE = 64 | 8; // storage + copy to + copy from; read back + copy to; small numbers + copy to
/** Pictures kept on the card: three in a row, and those the next look is already waiting for. */
const KEEP = 6;

/** The same sums as `lay`: whole colour points, mixed from the four around each place in sixteenths. */
const LAY = /* wgsl */ `
struct Q { a: vec4f, b: vec4f, c: vec4f, size: vec4u };
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> q: Q;
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let w = q.size.x; let h = q.size.y; if (id.x >= w || id.y >= h) { return; }
  let p = vec3f(f32(id.x), f32(id.y), 1.0); let d = dot(q.c.xyz, p);
  let x = clamp(dot(q.a.xyz, p) / d, 0.0, f32(w) - 1.001); let y = clamp(dot(q.b.xyz, p) / d, 0.0, f32(h) - 1.001);
  let ix = u32(x); let iy = u32(y); let fx = u32((x - f32(ix)) * 16.0); let fy = u32((y - f32(iy)) * 16.0); let k = iy * w + ix;
  let c0 = src[k]; let c1 = src[k + 1u]; let c2 = src[k + w]; let c3 = src[k + w + 1u];
  let wd = fx * fy; let wc = 16u * fy - wd; let wb = 16u * fx - wd; let wa = 256u - 16u * fx - 16u * fy + wd; let m = 0xff00ffu;
  let rb = (((c0 & m) * wa + (c1 & m) * wb + (c2 & m) * wc + (c3 & m) * wd) >> 8u) & m;
  let g = (((c0 >> 8u) & 255u) * wa + ((c1 >> 8u) & 255u) * wb + ((c2 >> 8u) & 255u) * wc + ((c3 >> 8u) & 255u) * wd) & 0xff00u;
  dst[q.size.z + id.y * w + id.x] = rb | g | 0xff000000u;
}`;

export type Eyes = { look(l: Trio[]): Promise<Float32Array[]>; close(): Promise<unknown> };
export async function openEyes(ort: typeof Ort, file: Uint8Array, [w, h]: [number, number]): Promise<Eyes> {
  const s = await ort.InferenceSession.create(file, { executionProviders: [{ name: 'webgpu' }], enableGraphCapture: true, freeDimensionOverrides: { height: h, width: w } }), dev = (await ort.env.webgpu.device) as unknown as Gpu;
  // Everything put on the card is taken off again at the end, and also when something goes wrong on the way.
  const made: Buf[] = [], make = (o: { size: number; usage: number }) => { const b = dev.createBuffer(o); made.push(b); return b; }, close = async () => { await s.release(); for (const b of made.splice(0)) b.destroy(); };
  try { return await ready(); } catch (e) { await close().catch(() => undefined); throw e; }
  async function ready(): Promise<Eyes> {
  const n = w * h, map = (w >> 1) * (h >> 1) * 4, input = make({ size: 3 * n * 4, usage: STORE }), out = make({ size: map, usage: STORE });
  const run = recorded(s, { px: ort.Tensor.fromGpuBuffer(input as never, { dataType: 'int32', dims: [3, h, w] }) }, { heat: ort.Tensor.fromGpuBuffer(out as never, { dataType: 'float32', dims: [1, 1, h >> 1, w >> 1] }) }, [input, out]);
  const pipe = dev.createComputePipeline({ layout: 'auto', compute: { module: dev.createShaderModule({ code: LAY }), entryPoint: 'main' } }), notes = [0, 1].map(() => make({ size: 64, usage: NOTE })), write = (b: Buf, d: ArrayBufferView) => dev.queue.writeBuffer(b, 0, d as Float32Array);
  // The pictures that were used last. A picture is known by its memory, which nobody writes to again.
  const have: { px: Int32Array | null; b: Buf }[] = [], spare: { b: Buf; size: number }[] = [], shelves: Record<number, Buf> = {};
  const put = ({ px }: Picture): Buf => {
    let i = have.findIndex((q) => q.px === px); if (i < 0) { i = have.length < KEEP ? have.push({ px: null, b: make({ size: n * 4, usage: STORE }) }) - 1 : 0; have[i].px = px; write(have[i].b, px); }
    const q = have.splice(i, 1)[0]; have.push(q); return q.b;
  };
  const back = async <T>(size: number, fill: (e: Encoder, b: Buf) => void, use: (d: ArrayBuffer) => T): Promise<T> => {
    const at = spare.findIndex((q) => q.size === size), q = at < 0 ? { b: make({ size, usage: READ }), size } : spare.splice(at, 1)[0], e = dev.createCommandEncoder(); fill(e, q.b); dev.queue.submit([e.finish()]); await q.b.mapAsync(1); const r = use(q.b.getMappedRange().slice(0)); q.b.unmap(); spare.push(q); return r;
  };
  const stack = (q: Trio) => {
    const now = put(q.now), sides = [q.before ?? q.now, q.after ?? q.now].map(put), e = dev.createCommandEncoder();
    bends(q).forEach((m: Bend, i) => {
      const v = new ArrayBuffer(64); new Float32Array(v).set([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0]); new Uint32Array(v, 48).set([w, h, i * 2 * n, 0]); write(notes[i], new Uint8Array(v));
      const p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [sides[i], input, notes[i]].map((buffer, binding) => ({ binding, resource: { buffer } })) })); p.dispatchWorkgroups(Math.ceil(w / 16), Math.ceil(h / 16)); p.end();
    });
    e.copyBufferToBuffer(now, 0, input, n * 4, n * 4); dev.queue.submit([e.finish()]);
  };
  // The laying is tried out against the same sums on the processor, with a bend like that of a turning camera.
  const px = Int32Array.from({ length: n }, (_, i) => { const x = i % w, y = (i / w) | 0; return (255 << 24) | (((x * 5 + y * 3) & 127) << 16) | (((x * 2 + y * 7) & 127) << 8) | ((x + y) & 127); }), m: Bend = [1.01, 0.004, 9.3, -0.003, 1.008, -6.6, 3e-6, -2e-6, 1], want = new Int32Array(n); lay(px, w, h, m, want, 0);
  stack({ before: null, now: { t: 0, px }, after: { t: 1, px: px.slice() }, on: { before: null, after: m } }); const got = await back(n * 4, (e, b) => e.copyBufferToBuffer(input, 2 * n * 4, b, 0, n * 4), (d) => new Int32Array(d));
  let off = 0; for (let i = 0; i < n; i += 7) for (const k of [0, 8, 16]) if (Math.abs(((got[i] >> k) & 255) - ((want[i] >> k) & 255)) > 24) off++; if (off > (3 * n) / 7 / 100) throw new Error(`pictures are laid wrongly (${off})`);
  return {
    close,
    /** All answers are fetched together, because waiting for the card costs more than the copy. */
    async look(l) {
      // Each map is moved aside before the next look writes over it.
      const all = shelf(l.length); for (const [i, q] of l.entries()) { stack(q); await run(); const e = dev.createCommandEncoder(); e.copyBufferToBuffer(out, 0, all, i * map, map); dev.queue.submit([e.finish()]); }
      const d = await back(l.length * map, (e, b) => e.copyBufferToBuffer(all, 0, b, 0, l.length * map), (d) => new Float32Array(d)); return l.map((_, i) => d.subarray((i * map) / 4, ((i + 1) * map) / 4));
    },
  };
  function shelf(k: number): Buf { shelves[k] ??= make({ size: k * map, usage: STORE }); return shelves[k]; }
  }
}
