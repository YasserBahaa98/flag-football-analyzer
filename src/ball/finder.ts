// Goes through pictures in order and has the AI look at each one together with the one before and the one after.
import type { Look } from '../auto/flight';
import { pyramid, type Pyramid } from '../auto/flow';
import type { Gray } from '../core/camera';
import { between, grown, type Bend } from './plane';
import type { Picture } from './spots';

export type Seen = Pick<Look, 't' | 'spots'>;
/** Three pictures in a row, and how the outer two have to be bent to lie on the middle one. */
export type Trio = { before: Picture | null; now: Picture; after: Picture | null; on: { before: Bend | null; after: Bend | null } };
type Held = Picture & { pyr: Pyramid; mine: boolean };
export class Finder {
  private before: Held | null = null; private now: Held | null = null; private on: Bend | null = null; private jobs: Promise<Seen>[] = [];
  constructor(private look: (q: Trio) => Promise<Look['spots']>, private size: [number, number]) {}
  /** `small` is the same picture in grey, to see how the camera moved. Pictures that are not `mine` only help their neighbours. */
  add(t: number, px: Int32Array, small: Gray, mine = true): Promise<unknown> {
    const next: Held = { t, px, pyr: pyramid(small), mine }, bend = this.now && between(this.now.pyr, next.pyr), up = bend && grown(bend, this.size[0] / small.w), job = this.now && this.middle(next, up);
    this.before = this.now; this.now = next; this.on = up; return job ?? Promise.resolve();
  }
  private middle(after: Held | null, on: Bend | null): Promise<unknown> | null {
    const { t, mine } = this.now!; if (!mine) return null; const job = this.look({ before: this.before, now: this.now!, after, on: { before: this.on, after: on } }).then((spots) => ({ t, spots })); job.catch(() => undefined); this.jobs.push(job); return job;
  }
  async end(): Promise<Seen[]> { if (this.now) this.middle(null, null); this.now = null; return Promise.all(this.jobs); }
}
