// Turns numbers into a few focus areas, each tied to the plays behind it.
import { betterOption, mean, playerStats, tally, tendencies, teamStats, type PlayInfo, type PlayerStats } from './analyze';
import type { Play, Project } from './types';

export type Drill = { name: string; minutes: number; how: string; group: 'Receivers' | 'Quarterbacks' | 'Defence' | 'Whole team' };
export const DRILLS = {
  hands: { name: 'Distraction catches', minutes: 8, group: 'Receivers', how: 'Pairs, 8 yards apart. A third player waves a hand across the ball as it arrives. 10 catches each, watching the ball into the hands and tucking it.' },
  sharp: { name: 'Three-step breaks', minutes: 10, group: 'Receivers', how: 'Run 7 yards at full speed to a cone, sink the hips and leave the cone in no more than three steps. 6 reps each way. A partner calls out if you slow down early.' },
  release: { name: 'Beat the defender', minutes: 10, group: 'Receivers', how: 'One on one with a defender 5 yards off. Attack their front shoulder, then break. Win by being two arm lengths clear when the coach shouts "ball". 5 reps, then swap.' },
  depth: { name: 'Run it to the cone', minutes: 8, group: 'Receivers', how: 'Cones at the exact break depth of your two main routes. Run each 5 times without looking down. The quarterback throws on time, not on sight.' },
  upfield: { name: 'Catch, turn, go', minutes: 8, group: 'Receivers', how: 'Catch a short pass, get both feet pointing upfield within one step and pass a defender in a 5-yard lane. 8 reps.' },
  quick: { name: 'Beat the clock', minutes: 10, group: 'Quarterbacks', how: 'Five routes on air. The coach counts aloud and the ball must leave by "two-and-a-half". Then add a rusher.' },
  scan: { name: 'Find the free player', minutes: 10, group: 'Quarterbacks', how: 'Four receivers, three defenders. The coach leaves a different receiver free each rep. Look, reset the feet, throw. 12 reps.' },
  accuracy: { name: 'Moving targets', minutes: 10, group: 'Quarterbacks', how: 'Receivers run outs, ins and posts with no defence. Aim for the front shoulder. 5 throws of each, and count how many are caught in stride.' },
  pull: { name: 'Mirror and pull', minutes: 10, group: 'Defence', how: 'In a 5 by 10 yard box, a runner tries to pass a defender. Watch the hips, not the ball, close to an arm length, then pull. 6 reps, then swap.' },
  cover: { name: 'Shadow coverage', minutes: 10, group: 'Defence', how: 'Cover a receiver through 10-yard routes with hands behind your back. Stay within arm\'s reach at the break. 6 reps each.' },
  spacing: { name: 'Spacing walk-through', minutes: 8, group: 'Whole team', how: 'Walk each main play, freezing at the throw. Every receiver should be at least 6 yards from the next one. Repeat at speed.' },
  script: { name: 'Same look, new play', minutes: 12, group: 'Whole team', how: 'Line up in your most-used formation and run three different plays from it. The defence calls out its guess before each snap. Aim to be guessed right less than half the time.' },
  install: { name: 'Fix one play', minutes: 12, group: 'Whole team', how: 'Take your least successful play. Walk it, run it on air, then against defence. Keep it only if it works 3 times out of 5.' },
} satisfies Record<string, Drill>;

export type Focus = { title: string; why: string; plays: Play[]; drill: Drill; weight: number; small: boolean };

const pc = (a: number, b: number) => Math.round((a / b) * 100);
const f1 = (v: number) => v.toFixed(1);

export function playerFocus(proj: Project, infos: PlayInfo[], id: string, s: PlayerStats = playerStats(proj, infos, id)): Focus[] {
  const out: Focus[] = [], team = proj.players.filter((p) => p.side === 'us' && p.id !== id).map((p) => playerStats(proj, infos, p.id));
  const add = (weight: number, n: number, title: string, why: string, plays: Play[], drill: Drill) => out.push({ title, why, plays, drill, weight, small: n < 5 });

  const drops = s.targets.filter((i) => i.play.result !== 'complete');
  if (s.targets.length >= 3 && s.catches.length / s.targets.length < 0.7)
    add(1.2 - s.catches.length / s.targets.length, s.targets.length, 'Finish more catches', `Caught ${s.catches.length} of ${s.targets.length} passes thrown your way (${pc(s.catches.length, s.targets.length)}%).`, drops.map((i) => i.play), DRILLS.hands);

  const others = mean(team.map((t) => t.sepThrow).filter((v): v is number => v !== undefined));
  const measured = s.routes.filter((q) => q.me.sepThrow !== undefined);
  if (measured.length >= 4 && s.sepThrow !== undefined && (s.sepThrow < 2.2 || (others !== undefined && s.sepThrow < Math.min(3.5, others * 0.85))))
    add(1, measured.length, 'Get more open', `The nearest defender was ${f1(s.sepThrow)} yards away on average when the ball was thrown${others ? `. Teammates average ${f1(others)}` : ''}.`,
      [...measured].sort((a, b) => a.me.sepThrow! - b.me.sepThrow!).slice(0, 4).map((q) => q.i.play), DRILLS.release);

  const slow = s.routes.filter((q) => (q.me.slowdown ?? 0) > 0.55 && ['In', 'Out', 'Post', 'Corner', 'Slant'].includes(q.me.route!));
  if (slow.length >= 3) add(0.7, slow.length, 'Keep speed through the break', `Lost more than half your speed when changing direction on ${slow.length} routes.`, slow.slice(0, 4).map((q) => q.i.play), DRILLS.sharp);

  for (const r of s.byRoute) {
    const d = r.runs.map((q) => q.me.breakDepth).filter((v): v is number => v !== undefined), spread = d.length >= 3 ? Math.max(...d) - Math.min(...d) : 0;
    if (spread > 3) { add(0.6, d.length, `Run the ${r.route.toLowerCase()} to the same depth`, `Broke anywhere from ${f1(Math.min(...d))} to ${f1(Math.max(...d))} yards deep. The quarterback needs one spot to throw to.`, r.runs.slice(0, 4).map((q) => q.i.play), DRILLS.depth); break; }
  }
  const short = s.catches.filter((i) => i.yac !== undefined && i.yac < 2);
  if (s.catches.length >= 3 && s.yac !== undefined && s.yac < 3) add(0.6, s.catches.length, 'Turn upfield sooner', `Gained ${f1(s.yac)} yards on average after the catch.`, short.map((i) => i.play), DRILLS.upfield);

  const tries = s.pulls.length + s.missed.length;
  if (s.missed.length >= 2 && s.missed.length / tries >= 0.25) add(0.75 + s.missed.length / tries, tries, 'Finish the flag pull', `Missed ${s.missed.length} of ${tries} flag pulls.`, s.missed.map((i) => i.play), DRILLS.pull);

  if (s.passes.length >= 4) {
    const late = s.passes.filter((i) => (i.timeToThrow ?? 0) > 2.8);
    if (late.length >= 3 && late.length / s.passes.length >= 0.3) add(0.8, s.passes.length, 'Throw sooner', `Average ${f1(s.timeToThrow!)} seconds from snap to throw, and over 2.8 seconds on ${late.length} passes.`, late.slice(0, 5).map((i) => i.play), DRILLS.quick);
    const better = s.passes.filter((i) => betterOption(i));
    if (better.length >= 2) add(0.7 + better.length / s.passes.length, s.passes.length, 'Look for the open player', `On ${better.length} of ${s.passes.length} passes a teammate had at least 2.5 yards more room than the target.`, better.map((i) => i.play), DRILLS.scan);
    if (s.passComplete / s.passes.length < 0.6) add(0.9, s.passes.length, 'Complete more passes', `Completed ${s.passComplete} of ${s.passes.length} (${pc(s.passComplete, s.passes.length)}%).`, s.passes.filter((i) => i.play.result !== 'complete').slice(0, 5).map((i) => i.play), DRILLS.accuracy);
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 3);
}

export function strengths(s: PlayerStats, focus: Focus[] = []): string[] {
  const weak = new Set(focus.map((f) => f.drill));
  const out: string[] = [];
  if (s.targets.length >= 3 && s.catches.length / s.targets.length >= 0.75) out.push(`Reliable hands: ${s.catches.length} catches from ${s.targets.length} targets.`);
  if (s.sepThrow !== undefined && s.sepThrow > 3.5 && s.routes.length >= 4 && !weak.has(DRILLS.release)) out.push(`Gets open: ${f1(s.sepThrow)} yards of room on average.`);
  if (s.yac !== undefined && s.yac > 6 && s.catches.length >= 3) out.push(`Dangerous after the catch: ${f1(s.yac)} extra yards on average.`);
  if (s.pulls.length >= 3 && s.missed.length / (s.pulls.length + s.missed.length) < 0.2) out.push(`Sure flag puller: ${s.pulls.length} pulls, ${s.missed.length} missed.`);
  if (s.passes.length >= 6 && s.passComplete / s.passes.length >= 0.65) out.push(`Accurate: ${s.passComplete} of ${s.passes.length} passes completed.`);
  const best = s.byRoute.filter((r) => r.runs.length >= 3 && r.sep !== undefined).sort((a, b) => b.sep! - a.sep!)[0];
  if (best && best.sep! > 3) out.push(`Best route: the ${best.route.toLowerCase()}, with ${f1(best.sep!)} yards of room.`);
  return out.slice(0, 3);
}

export function teamFocus(proj: Project, infos: PlayInfo[]): Focus[] {
  const s = teamStats(proj, infos, 'us'), out: Focus[] = [];
  const add = (weight: number, n: number, title: string, why: string, plays: Play[], drill: Drill) => out.push({ title, why, plays, drill, weight, small: n < 5 });
  const poor = s.byCall.filter((c) => c.judged >= 3 && c.wins / c.judged < 0.4).sort((a, b) => a.wins / a.judged - b.wins / b.judged)[0];
  if (poor) add(1, poor.judged, `Fix or drop "${poor.label}"`, `It worked ${poor.wins} of ${poor.judged} times.`, poor.plays, DRILLS.install);
  const tight = infos.filter((i) => i.play.offense === 'us' && i.spacing !== undefined && i.spacing < 5);
  if (tight.length >= 3) add(0.8, tight.length, 'Spread out more', `Receivers averaged under 5 yards from their nearest teammate on ${tight.length} passes, so one defender could cover two.`, tight.slice(0, 5).map((i) => i.play), DRILLS.spacing);
  const habit = tendencies(proj, infos, 'us').filter((t) => t.share >= 0.7)[0];
  if (habit) add(0.7, habit.n, 'Be harder to predict', `${habit.text} ${Math.round(habit.share * 100)}% of the time (${habit.n} plays).`, habit.plays.slice(0, 5), DRILLS.script);
  const def = infos.filter((i) => i.play.offense === 'them'), misses = def.reduce((n, i) => n + (i.play.missedPullIds?.length ?? 0), 0), pulls = def.filter((i) => i.play.pullerId && i.play.result !== 'interception').length;
  if (misses >= 3 && misses / (misses + pulls) > 0.25) add(0.95, misses + pulls, 'Team flag pulling', `${misses} missed pulls against ${pulls} made.`, def.filter((i) => i.play.missedPullIds?.length).map((i) => i.play), DRILLS.pull);
  const better = s.passes.filter((i) => betterOption(i));
  if (better.length >= 3) add(0.6 + better.length / s.passes.length, s.passes.length, 'Find the open player', `A teammate had clearly more room than the target on ${better.length} of ${s.passes.length} passes.`, better.slice(0, 5).map((i) => i.play), DRILLS.scan);
  if (s.timeToThrow && s.timeToThrow > 2.8) add(0.6, s.passes.length, 'Get the ball out sooner', `The team averages ${f1(s.timeToThrow)} seconds from snap to throw.`, s.passes.filter((i) => (i.timeToThrow ?? 0) > 2.8).slice(0, 5).map((i) => i.play), DRILLS.quick);
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4);
}

export type PracticeBlock = { minutes: number; name: string; how: string; reason: string; players: string[] };
/** Builds a session from what the film shows, sharing time between team and player needs. */
export function practicePlan(proj: Project, infos: PlayInfo[], minutes: number): PracticeBlock[] {
  const blocks: PracticeBlock[] = [{ minutes: 8, name: 'Warm-up', how: 'Light jog, leg swings, side shuffles, then three build-up runs to full speed.', reason: 'Prepares legs for sprinting and cutting.', players: [] }];
  const final: PracticeBlock = { minutes: 12, name: 'Live 5 v 5', how: 'Play real downs. Film it from the same spot as your games so you can compare.', reason: 'Tests today\'s work at game speed.', players: [] };
  const want = new Map<Drill, { weight: number; reasons: string[]; players: Set<string> }>();
  const push = (f: Focus, who?: string) => {
    const w = want.get(f.drill) ?? { weight: 0, reasons: [], players: new Set<string>() };
    w.weight += f.weight; if (who) w.players.add(who);
    w.reasons.push(who ? `${f.title}. ${who}: ${f.why.charAt(0).toLowerCase()}${f.why.slice(1)}` : `${f.title}. ${f.why}`);
    want.set(f.drill, w);
  };
  teamFocus(proj, infos).forEach((f) => push(f));
  proj.players.filter((p) => p.side === 'us').forEach((p) => playerFocus(proj, infos, p.id).forEach((f) => push(f, p.name)));
  let left = minutes - 20;
  for (const [drill, w] of [...want].sort((a, b) => b[1].weight - a[1].weight)) {
    if (drill.minutes > left) continue;
    left -= drill.minutes;
    blocks.push({ minutes: drill.minutes, name: drill.name, how: drill.how, reason: w.reasons[0], players: [...w.players] });
  }
  if (left >= 5) final.minutes += left;
  return [...blocks, final];
}

export { tally };
