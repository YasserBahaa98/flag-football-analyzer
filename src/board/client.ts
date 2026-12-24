// Reads the score board of a game: looks for it first, then only at the strip where it is.
import type { Board, Play } from '../core/types';
import type { VideoSource } from '../ui/source';
import { agree, readBoard, type Word } from './board';
import type { BoardAsk, BoardReply } from './worker';
import findUrl from './find.onnx?url';
import readUrl from './read.onnx?url';

/** No answer for this long, in milliseconds, means it does not work on this computer. */
const PATIENCE = 60000;
/** Where in the video a board is looked for, as shares of the plays, before it counts as one without. */
const TRIES = [0, 1 / 3, 2 / 3, 1];
const WIDE = 1920;

class Reader {
  private w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  constructor(private signal: AbortSignal) {}
  private ask(q: BoardAsk, move: Transferable[] = []) {
    return new Promise<Exclude<BoardReply, { type: 'error' }>>((ok, no) => {
      if (this.signal.aborted) return no(new Error('stopped'));
      const end = () => { clearTimeout(late); this.signal.removeEventListener('abort', off); }, bad = (m: string) => { end(); no(new Error(m)); }, off = () => bad('stopped'), late = setTimeout(() => bad('no answer'), PATIENCE);
      this.signal.addEventListener('abort', off); this.w.onerror = (e) => bad(e.message || 'could not start'); this.w.onmessage = ({ data }: MessageEvent<BoardReply>) => { if (data.type === 'error') bad(data.message); else { end(); ok(data); } }; this.w.postMessage(q, move);
    });
  }
  load() { return this.ask({ type: 'load', find: new URL(findUrl, location.href).href, read: new URL(readUrl, location.href).href }); }
  async look(d: ImageData, longest: number): Promise<Word[]> { const r = await this.ask({ type: 'look', pic: { w: d.width, h: d.height, d: d.data }, longest }, [d.data.buffer]); return r.type === 'words' ? r.words : []; }
  close() { this.w.terminate(); }
}

/**
 * The board of every play in the list that shows one. Never throws: without a board, or when something fails, plays are left out.
 * `note` says for the speed report what happened.
 */
export async function readBoards(s: VideoSource, plays: Play[], signal: AbortSignal, onStep: (done: number, total: number) => void): Promise<{ boards: Map<string, Board>; note: string; ms: number }> {
  const boards = new Map<string, Board>(), began = performance.now(), r = new Reader(signal), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!, l = [...plays].sort((a, b) => a.start - b.start); let row = null as { y: number; h: number } | null, note = '';
  const [vw, vh] = s.size(), W = Math.min(WIDE, Math.max(1280, vw)), H = Math.round((W * vh) / vw);
  /** A strip of the picture, or all of it. Places come back as shares of the whole picture. */
  const words = async (t: number, y: number, h: number): Promise<Word[]> => {
    await s.seek(t); if (signal.aborted) throw new Error('stopped'); const top = Math.round(y * H), tall = Math.max(32, Math.round(h * H)); c.width = W; c.height = tall; g.drawImage(s.frame(), 0, (top / H) * vh, vw, (tall / H) * vh, 0, 0, W, tall);
    return (await r.look(g.getImageData(0, 0, W, tall), h > 0.5 ? 1280 : W)).map((w) => ({ ...w, y: (top + w.y * tall) / H, h: (w.h * tall) / H }));
  };
  try {
    await r.load(); const from = (p: Play) => p.moments.snap ?? p.start;
    for (const i of new Set(TRIES.map((k) => Math.round(k * (l.length - 1))))) {
      const w = await words(from(l[i]) + 1.2, 0, 1), b = readBoard(w); if (!b.score) continue;
      const k = w.find((q) => /\d?\d:\d\d/.test(q.s))!, h = Math.max(0.05, k.h * 3); row = { y: Math.max(0, Math.min(1 - h, k.y - h / 2)), h }; break;
    }
    if (row) for (const [i, p] of l.entries()) {
      const got: Board[] = []; for (const t of [from(p) + 0.3, from(p) + 1.2, p.end - 0.3].filter((t) => t < p.end)) got.push(readBoard(await words(t, row.y, row.h)));
      const b = agree(got); if (b) boards.set(p.id, b); onStep(i + 1, l.length);
    }
    note = row ? `read at ${boards.size} of ${l.length} plays` : 'no score board';
  } catch (e) { note = `stopped: ${(e as Error).message}`; boards.clear(); }
  r.close(); return { boards, note, ms: performance.now() - began };
}
