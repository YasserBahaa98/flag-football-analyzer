import { unchecked } from './again';
import { playInfo, playerStats, teamStats, tendencies, type PlayInfo } from './analyze';
import { playerFocus, teamFocus } from './coach';
import type { Project } from './types';
import { RESULTS } from './types';

const safe = (v: unknown) => {
  let s = v === undefined || v === null ? '' : String(v);
  if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`; // stop spreadsheets running text as formulas
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const table = (rows: unknown[][]) => rows.map((r) => r.map(safe).join(',')).join('\r\n');
const r1 = (v?: number) => (v === undefined ? '' : Math.round(v * 10) / 10);

export function playsCsv(proj: Project, infos: PlayInfo[]) {
  const name = (id?: string) => proj.players.find((p) => p.id === id)?.name ?? '';
  return table([
    ['Game', 'Play', 'Offence', 'Down', 'To go', 'Formation', 'Play call', 'Defence look', 'Result', 'Touchdown', 'Yards gained', 'Success', 'Passer', 'Target or carrier', 'Flag pull', 'Seconds to throw', 'Throw depth (yd, estimated)', 'Yards after catch (estimated)'],
    ...infos.map((i, n) => {
      const p = i.play, g = proj.games.find((q) => q.id === p.gameId);
      return [g?.name, n + 1, p.offense === 'us' ? proj.teamName : g?.opponent || 'Opponent', p.down, p.toGo, p.formation, p.call, p.look, p.result && `${RESULTS[p.result]}${unchecked(p) ? ' (read by the app, not checked)' : ''}`, p.touchdown ? 'Yes' : '', i.gain, i.success === undefined ? '' : i.success ? 'Yes' : 'No',
        name(p.passerId), name(p.targetId), name(p.pullerId), r1(i.timeToThrow), r1(i.throwAt?.depth), r1(i.yac)];
    }),
  ]);
}

export function playersCsv(proj: Project, infos: PlayInfo[]) {
  return table([
    ['Player', 'Number', 'Plays', 'Top speed (mph, estimated)', 'Distance (yd, estimated)', 'Targets', 'Catches', 'Receiving yards', 'Average room at throw (yd, estimated)', 'Passes', 'Completions', 'Interceptions', 'Flag pulls', 'Missed pulls'],
    ...proj.players.filter((p) => p.side === 'us').map((p) => {
      const s = playerStats(proj, infos, p.id);
      return [p.name, p.number, s.plays, r1(s.top), r1(s.distance), s.targets.length, s.catches.length, s.yards, r1(s.sepThrow), s.passes.length, s.passComplete, s.picks, s.pulls.length, s.missed.length];
    }),
  ]);
}

/** A ready-made message for a Claude chat. `playerId` narrows it to one player; `anonymous` swaps names for numbers. */
export function forClaude(proj: Project, infos: PlayInfo[], question: string, playerId?: string, anonymous = true) {
  const label = (id?: string) => { const p = proj.players.find((q) => q.id === id); return p ? (anonymous ? (p.side === 'us' ? `Player #${p.number}` : `Opponent #${p.number}`) : `${p.name} (#${p.number})`) : 'unknown'; };
  const clean = (s: string) => (anonymous ? proj.players.reduce((t, p) => (p.name ? t.split(p.name).join(label(p.id)) : t), s) : s);
  const s = teamStats(proj, infos, 'us'), n = (v?: number, u = '') => (v === undefined ? 'not measured' : `${Math.round(v * 10) / 10}${u}`);
  const lines = [
    'You are helping an amateur flag football coach. Use only the data below. Say when a sample is too small to trust, and refer to play numbers as evidence.',
    `\nQuestion: ${question}`,
    `\nTeam offence: ${s.plays.length} plays, ${s.wins} of ${s.judged} successful, ${s.completions} of ${s.passes.length} passes complete, ${s.interceptions} intercepted, ${s.touchdowns} touchdowns, ${n(s.yards)} yards per play, ${n(s.timeToThrow, ' s')} to throw.`,
    'Speeds, distances and room are estimates from one camera, usually within about half a yard when filmed from a height.',
  ];
  const who = proj.players.filter((p) => p.side === 'us' && (!playerId || p.id === playerId));
  lines.push('\nPlayers:');
  for (const p of who) {
    const q = playerStats(proj, infos, p.id);
    lines.push(`- ${label(p.id)}${p.position ? `, ${p.position}` : ''}: ${q.plays} plays, top speed ${n(q.top, ' mph')}, ${q.catches.length} of ${q.targets.length} targets caught, room at throw ${n(q.sepThrow, ' yd')}, ${q.passComplete} of ${q.passes.length} passes complete, ${q.pulls.length} flag pulls, ${q.missed.length} missed. Routes: ${q.byRoute.map((r) => `${r.route} ${r.runs.length} (${n(r.sep, ' yd room')})`).join(', ') || 'none'}.`);
    playerFocus(proj, infos, p.id, q).forEach((f) => lines.push(`  Flagged: ${f.title}. ${clean(f.why)}`));
  }
  if (!playerId) {
    teamFocus(proj, infos).forEach((f) => lines.push(`Team flag: ${f.title}. ${clean(f.why)}`));
    tendencies(proj, infos, 'us').forEach((t) => lines.push(`Habit: ${clean(t.text)}, ${Math.round(t.share * 100)}% of ${t.n} plays.`));
  }
  lines.push('\nPlays:');
  infos.forEach((i, k) => {
    const p = i.play;
    if (playerId && ![p.targetId, p.passerId, p.pullerId].includes(playerId) && !i.players.some((q) => q.id === playerId)) return;
    lines.push(`${k + 1}. ${p.offense === 'us' ? 'Our ball' : 'Their ball'}, down ${p.down ?? '?'} and ${p.toGo ?? '?'}, ${p.formation ?? 'formation ?'}, ${p.call ?? 'play ?'}, defence ${p.look ?? '?'}: ${p.result ? RESULTS[p.result].toLowerCase() + (unchecked(p) ? ' (read by the app, not checked)' : '') : 'no result'}${p.touchdown ? ' touchdown' : ''}, ${i.gain ?? '?'} yards, to ${label(p.targetId)}${i.throwAt ? `, ${Math.round(i.throwAt.depth)} yards deep` : ''}${i.timeToThrow ? `, ${n(i.timeToThrow)} s to throw` : ''}.`);
  });
  return lines.join('\n');
}

export function toBackup(p: Project) { return JSON.stringify({ app: 'flag-football-analyzer', saved: new Date().toISOString(), project: p }); }
export function fromBackup(text: string): Project {
  let d: { app?: string; project?: Project };
  try { d = JSON.parse(text); } catch { throw new Error('This file is not a backup from this app.'); }
  const p = d?.project;
  if (d?.app !== 'flag-football-analyzer' || !p || !Array.isArray(p.players) || !Array.isArray(p.games) || !Array.isArray(p.plays) || !p.field) throw new Error('This file is not a backup from this app.');
  if (p.version !== 1) throw new Error('This backup was made by a newer version of the app.');
  return { ...p, id: 'team' };
}
export const allInfos = (proj: Project, gameId?: string) => proj.plays.filter((p) => !gameId || p.gameId === gameId)
  .sort((a, b) => proj.games.findIndex((g) => g.id === a.gameId) - proj.games.findIndex((g) => g.id === b.gameId) || a.start - b.start).map((p) => playInfo(proj, p));
