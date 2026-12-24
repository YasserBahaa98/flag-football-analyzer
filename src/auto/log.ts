// What the automatic part did and how long each step took. It stays on this computer unless someone sends it.
import type { BallLog } from '../ball/client';
import type { Care } from '../core/care';
import type { Engine } from '../detect/worker';

/** Milliseconds, added up. The steps run at the same time, so together they take longer than `time`. */
export type Work = { time: number; pictures: number; looks: number; wait: number; draw: number; ai: number; maths: number };
export type RunLog = {
  kind: 'flag-football-analyzer log'; version: 1; day: string; browser: string; cores: number; memory?: number; isolated: boolean;
  video: { width: number; height: number; seconds: number }; reader: string; helpers: number; engine: Engine | null; began: number; ready: number; total: number;
  step: number; hz: number; search: Work; build: Work; ball?: BallLog; /** What came of reading the score board. */ board?: { note: string; ms: number }; beats: (number | null)[][]; windows: { start: number; end: number }[];
  results: { start: number; end: number; snap?: number; players?: number; doubts?: string[]; why?: string }[]; hidden: boolean; /** How much was asked of the graphics card, and how often it failed since the page was opened. */ card?: { care: Care; failures: number }; error?: string;
};
const work = (): Work => ({ time: 0, pictures: 0, looks: 0, wait: 0, draw: 0, ai: 0, maths: 0 });
export function newLog([width, height]: [number, number], seconds: number): RunLog {
  const n = navigator as Navigator & { deviceMemory?: number };
  return { kind: 'flag-football-analyzer log', version: 1, day: new Date().toISOString().slice(0, 10), browser: n.userAgent, cores: n.hardwareConcurrency, memory: n.deviceMemory, isolated: globalThis.crossOriginIsolated, video: { width, height, seconds }, reader: '', helpers: 0, engine: null, began: performance.now(), ready: 0, total: 0, step: 0, hz: 0, search: work(), build: work(), beats: [], windows: [], results: [], hidden: false };
}
/** Did the AI see players at all? In a flag football video there are usually ten or more people in the picture. */
export const crowd = (l: RunLog) => { const n = l.beats.map((b) => b[2] ?? 0).sort((a, b) => a - b); return n.length ? n[n.length >> 1] : 0; };
/** Replays were made without the ball, or the search for it broke off. */
export const noBall = (l: RunLog) => !!l.ball && (l.ball.engine === 'none' || l.ball.note.includes('stopped'));

const sec = (ms: number) => (ms < 9950 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
/** The log in words, for people. */
export function lines(l: RunLog): [string, string][] {
  const e = l.engine, part = (w: Work): string => `${sec(w.time)} s for ${w.pictures} pictures. Reading ${sec(w.wait + w.draw)} s, AI ${sec(w.ai)} s, maths ${sec(w.maths)} s, partly at the same time.`;
  return [
    ['Whole run', `${sec(l.total)} s for ${Math.round(l.video.seconds)} s of video`],
    ['AI runs on', e ? (e.engine === 'gpu' ? `graphics card${e.card ? ` (${e.card})` : ''}, ${e.ms.toFixed(0)} ms per look` : `processor (${e.copies > 1 ? `${e.copies} at once, ` : ''}${e.threads} of ${l.cores} cores${e.copies > 1 ? ' each' : ''}), ${e.ms.toFixed(0)} ms per look`) : 'not started'],
    ...(l.card ? [['Load on the graphics card', l.card.care === 'off' ? 'not used, as you asked' : `${l.card.care === 'gentle' ? 'gentle, at most half of the time' : 'normal, with a rest after each step'}${l.card.failures ? `. It failed ${l.card.failures} ${l.card.failures === 1 ? 'time' : 'times'}${l.card.failures > 1 ? ', so the processor took over' : ''}` : ''}`] as [string, string]] : []),
    ['Maths runs on', `${l.helpers} ${l.helpers === 1 ? 'core' : 'cores'}`], ['Reading the video', l.reader], ['Getting ready', `${sec(l.ready)} s`], ['Looking for plays', part(l.search)], ['Building replays', part(l.build)],
    ...(l.ball ? [['Looking for the ball', l.ball.engine === 'none' ? `not possible (${l.ball.note || 'unknown reason'})` : `${l.ball.pictures} pictures on the ${l.ball.engine === 'gpu' ? 'graphics card' : 'processor'}, ${l.ball.ms.toFixed(0)} ms each${l.ball.note.includes('stopped') ? `. It broke off: ${l.ball.note}` : ''}`] as [string, string]] : []),
    ...(l.board ? [['Reading the score board', `${l.board.note}, ${sec(l.board.ms)} s on the processor`] as [string, string]] : []), ['People in the picture', `${crowd(l)} most of the time`], ['Found', `${l.windows.length} stretches, ${l.results.filter((r) => !r.why).length} replays`],
  ];
}
