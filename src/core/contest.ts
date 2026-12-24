// Who came down with the ball? When two players went up for it the film often cannot tell, but a coach sees it at a glance. So the replay asks.
import type { PlayInfo } from './analyze';
import { unchecked } from './again';
import { interceptor } from './ball';
import { at } from './motion';
import type { Play } from './types';
import { isUnseen } from './unseen';

/** Somebody this close to the catch, in yards, may have caught it instead. Up to twice as far away they can still be chosen. */
const CLOSE = 2;
export type Claim = { id: string; offence: boolean };

/**
 * Everybody who may have the ball, the one the app thinks has it first. Empty when there is nothing to ask: nobody else was near,
 * or a person has looked at it already. An interception is rare and turns the game around, so that is always asked.
 */
export function claims(i: PlayInfo, /** The play as it is kept. `i` may have its end filled in, which nobody has said yet. */ kept: Play = i.play): Claim[] {
  const p = i.play, land = p.moments.catch; if (!unchecked(kept) || land === undefined || (p.result !== 'complete' && p.result !== 'interception')) return [];
  const id = p.result === 'interception' ? interceptor(i, land) : p.targetId, me = i.players.find((q) => q.id === id), a = me && at(me.path, land); if (!me || !a) return [];
  const claim = (id: string, side: string): Claim => ({ id, offence: side === p.offense }), near = i.players.filter((q) => q !== me && q.id !== p.passerId && !isUnseen(q, land)).flatMap((q) => { const b = at(q.path, land), d = b ? Math.hypot(b.x - a.x, b.y - a.y) : Infinity; return d < 2 * CLOSE ? [{ q, d }] : []; }).sort((x, y) => x.d - y.d);
  if (!(near[0]?.d < CLOSE) && !(p.auto!.saw!.dead && i.ending !== 'goal') && p.result !== 'interception') return [];
  // The one the pass was meant for belongs in the list, also when somebody else stood nearer.
  const meant = p.result === 'interception' ? i.players.find((q) => q.id === p.targetId && q !== me) : undefined, others = [...(meant ? [meant] : []), ...near.map((k) => k.q).filter((q) => q !== meant)].slice(0, 3);
  // The app put them in the defence only because of how the play went on, so they may be the receiver after all.
  const other: Claim[] = p.result === 'interception' && p.auto!.saw!.turned && me.id === p.auto!.saw!.takerId ? [{ id: me.id, offence: true }] : [];
  return [claim(me.id, me.side), ...other, ...others.map((q) => claim(q.id, q.side))];
}

/** Puts down who caught it, as a person says. Nobody means it fell to the ground. */
export function cameDown(p: Play, who: Claim | null, i: PlayInfo) {
  const had = p.result === 'interception' ? interceptor(i, p.moments.catch!) : p.targetId; p.auto!.agreed = true; if (!who) { p.result = 'incomplete'; p.takerId = undefined; return; }
  if (who.id === had && !(p.result === 'interception' && who.offence)) { if (p.result === 'interception') { p.takerId = who.id; p.auto!.saw!.takerId ??= who.id; } return; }
  p.result = who.offence ? 'complete' : 'interception'; if (who.offence) { const k = p.tracks.find((k) => (k.playerId ?? k.id) === who.id); if (k) k.side = p.offense; p.targetId = who.id; p.takerId = undefined; } else p.takerId = who.id;
}

/** The app looked for a throw and saw none. That is right for a flag pulled early, but a pass it missed looks the same. Nobody has said yet which it was. */
export const noThrow = (p: Play) => !!p.auto?.saw && !p.auto.saw.result && !p.auto.agreed && !p.result && !p.targetId && !p.touchdown && p.gain === undefined && [p.moments.throw, p.moments.catch, p.moments.pull].every((t) => t === undefined);
/** Is there something about the ball in this play that a person should look at? */
export const toCheck = (i: PlayInfo, kept: Play = i.play) => i.players.length > 0 && (noThrow(kept) || claims(i, kept).length > 0);
