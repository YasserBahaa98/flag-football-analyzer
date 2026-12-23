import { afterEach, expect, it, vi } from 'vitest';
import { Crew } from '../src/auto/crew';
import { BallEye } from '../src/ball/client';

/** A worker that never answers. */
class Silent { onmessage = null; onerror = null; postMessage() {} terminate() {} }
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('a helper that was closed answers right away instead of never', async () => {
  vi.stubGlobal('Worker', Silent); const crew = new Crew(2, () => undefined), h = crew.next(), before = h.ask({ type: 'begin', id: 0, aspect: 1.8 }); before.catch(() => undefined);
  crew.close(new Error('Stopped')); await expect(before).rejects.toThrow('Stopped'); await expect(h.ask({ type: 'begin', id: 1, aspect: 1.8 })).rejects.toThrow('Stopped');
});
it('the ball AI can be stopped while it loads, and gives up by itself when it never starts', async () => {
  vi.stubGlobal('Worker', Silent); vi.stubGlobal('location', { href: 'http://localhost/' });
  let eye!: BallEye; const loading = BallEye.open([1280, 720], true, 2, (b) => { eye = b; }); eye.close(); expect((await loading).works).toBe(false);
  vi.useFakeTimers(); const never = BallEye.open([1280, 720], true, 2); await vi.advanceTimersByTimeAsync(121000); const b = await never; expect(b.works).toBe(false); expect(b.log.note).toContain('too long');
});
