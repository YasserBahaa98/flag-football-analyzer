import { peaks, sample } from '/home/user/flag-football-analyzer/src/ball/spots';
(globalThis as any).go = async (url: string, how: string, W: number, H: number) => {
  const ort: any = await import('onnxruntime-web/webgpu'); ort.env.wasm.wasmPaths = '/ort/'; const f = new Uint8Array(await (await fetch(url)).arrayBuffer()), px = sample(W, H);
  const run = async (o: any) => { const n = await ort.InferenceSession.create(f, { ...o, freeDimensionOverrides: { height: H, width: W } }), r = await n.run({ px: new ort.Tensor('int32', px, [3, H, W]) }), c: any = {}; for (const k in r) c[k] = [r[k].dims, r[k].data.slice()]; await n.release(); return c; };
  const o: any = how === 'nchw' ? { executionProviders: [{ name: 'webgpu', preferredLayout: 'NCHW' }] } : how.startsWith('opt') ? { executionProviders: ['webgpu'], graphOptimizationLevel: how.slice(4) } : { executionProviders: ['webgpu'] };
  const a = await run({ executionProviders: ['wasm'] }), b = await run(o), out: string[] = [how];
  for (const k in a) { let d = 0, m = 0; const x = a[k][1], y = b[k][1]; for (let i = 0; i < x.length; i++) { d = Math.max(d, Math.abs(x[i] - y[i])); m = Math.max(m, Math.abs(x[i])); } if (Object.keys(a).length < 3 || d > 0.01 * m) out.push(`${k} ${a[k][0].join('x')} largest ${m.toFixed(2)} difference ${d.toFixed(3)}`); if (Object.keys(a).length < 3) out.push(peaks(y, W >> 1, H >> 1).slice(0, 2).map((q) => `${(q.x * W).toFixed(0)},${(q.y * H).toFixed(0)} ${q.s.toFixed(3)}`).join(' | ')); }
  return out.slice(0, 7).join('\n') + `\n(${out.length - 1} shown or more)`;
};
