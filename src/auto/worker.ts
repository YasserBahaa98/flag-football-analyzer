/// <reference lib="webworker" />
// The heavy maths runs here so the page stays usable while a video is being worked through.
import type { Gray } from '../core/camera';
import type { Field } from '../core/types';
import { pyramid, type Pyramid } from './flow';
import { Shot, type Outcome } from './make';
import type { Seen } from './people';
import { stir, type Beat } from './plays';

export type AutoAsk =
  | { type: 'beat'; t: number; dt: number; a: Gray; b: Gray; people: Seen[] }
  | { type: 'begin'; aspect: number }
  | { type: 'frame'; t: number; small: Gray; big?: Gray; people: Seen[] }
  | { type: 'finish'; size: number; field: Field; trust: boolean };
export type AutoReply = { type: 'beat'; beat: Beat; ms: number } | { type: 'ok'; ms: number } | { type: 'made'; out: Outcome; ms: number } | { type: 'error'; message: string };

let shot: Shot | null = null, before: Pyramid | undefined;
type Raw = { type: 'beat'; beat: Beat } | { type: 'ok' } | { type: 'made'; out: Outcome } | { type: 'error'; message: string };
const work = (q: AutoAsk): Raw => {
  if (q.type === 'beat') { const a = pyramid(q.a, 5), b = pyramid(q.b, 5), beat = { t: q.t, ...stir(a, b, q.dt, q.people, before) }; before = b; return { type: 'beat', beat }; }
  if (q.type === 'begin') { shot = new Shot(q.aspect); return { type: 'ok' }; }
  if (!shot) return { type: 'error', message: 'Nothing to work on' };
  if (q.type === 'frame') { shot.add(q.t, q.small, q.people, q.big); return { type: 'ok' }; }
  const out = shot.finish({ size: q.size, field: q.field, trust: q.trust }); shot = null; return { type: 'made', out };
};
onmessage = ({ data }: MessageEvent<AutoAsk>) => { const t0 = performance.now(); let r: AutoReply; try { r = { ...work(data), ms: performance.now() - t0 } as AutoReply; } catch (e) { r = { type: 'error', message: e instanceof Error ? e.message : String(e) }; } postMessage(r); };
