// What the guided tour says and where it points. How it moves around is in Tour.tsx.
import { playInfo } from '../core/analyze';
import type { Play, Project } from '../core/types';
import type { IconName } from './icons';
import type { Page } from './store';

export type Box = { x: number; y: number; w: number; h: number };
type Size = { w: number; h: number };

/** What must be there before something can be shown. If your own team does not have it, the demo season does. */
export type Need = 'own' | 'game' | 'plays' | 'replay';
/** One place in the app: a page, a tab to open there, and what to point at. The first one that is on the page is used. */
export type Place = { page: Page; q?: Record<string, string | undefined>; tab?: string; at: [target: string, text: string][] };
export type Topic = { label: string; title: string; icon: IconName; need: Need; places: (c: Around) => Place[] };
export type Around = { proj: Project; play?: Play; made?: Play; touch: boolean };

export const canReplay = (proj: Project, p: Play) => { if (!p.tracks.length) return false; const i = playInfo(proj, p); return i.mapped && i.players.length > 0; };
export const has = (proj: Project, need: Need) => need === 'own' ? proj.id !== 'demo' : need === 'game' ? proj.games.length > 0 : need === 'plays' ? proj.plays.length > 0 : proj.plays.some((p) => canReplay(proj, p));
/** Stays with the play on screen where that is possible. `made` is one the app built from a video. */
export function around(proj: Project, current: string | null, touch: boolean): Around {
  const order = [...proj.plays].sort((a, b) => Number(b.id === current) - Number(a.id === current));
  return { proj, touch, play: order.find((p) => canReplay(proj, p)) ?? order[0], made: order.find((p) => p.auto && canReplay(proj, p)) };
}

const T = (name: string) => `[data-tour="${name}"]`, film = (p?: Play, step?: string) => ({ game: p?.gameId, play: p?.id, step });
const TOPICS = {
  video: { label: 'Add a game video', title: 'Start with your video', icon: 'upload', need: 'own', places: ({ proj }) => [{ page: 'film', at: [
    ['.drop', 'Drop your game video here, or press "Choose a video". It stays on your computer.'],
    [T('add'), `Press "Add a game", then choose its video.${proj.games.length ? '' : ' It stays on your computer.'}`]] }] },
  plays: { label: 'See the plays the app found', title: 'The app finds the plays', icon: 'film', need: 'game', places: ({ play, proj }) => [{ page: 'film', q: { game: play?.gameId }, at: [
    [T('plays'), 'The app goes through the video by itself and lists every play here. Click a play to open it.'],
    [T('open'), (proj.games.find((g) => g.id === play?.gameId) ?? proj.games[proj.games.length - 1])?.video ? 'Choose the same video again here. Your plays are still saved, and the list of them comes back.' : 'Choose the game video here. The app goes through it by itself and lists every play.']] }] },
  replay: { label: 'Watch a play in 3D', title: 'Watch it in 3D', icon: 'replay', need: 'replay', places: ({ play }) => [{ page: 'replay', q: { play: play?.id }, at: [
    ['.stage.replay', 'Every play becomes a 3D replay. Use the play button under the field, and drag the grass to turn the view.']] }] },
  both: { label: 'See the video next to the replay', title: 'Video and replay together', icon: 'two', need: 'replay', places: ({ play }) => [{ page: 'replay', q: { play: play?.id }, at: [
    [`${T('both')}, .stage.replay:has(> .view.two)`, 'Press "Video side by side" to see the game video next to the replay. One play button runs both, at the same moment.']] }] },
  whatif: { label: 'Try a "What if?"', title: 'What if?', icon: 'edit', need: 'replay', places: ({ play }) => [{ page: 'replay', q: { play: play?.id }, at: [
    ['.stage.replay > .view', 'Pause, drag a player somewhere else, then press "Play my version". "Back to the real play" shows what really happened again.']] }] },
  camera: { label: 'Look from another angle', title: 'Look from anywhere', icon: 'orbit', need: 'replay', places: ({ play, touch }) => [{ page: 'replay', q: { play: play?.id }, at: [
    ['.cams', touch ? 'Choose where to watch from. "Overhead" looks down from above, "Player\'s eyes" shows what one player saw.' : 'Choose where to watch from. With "Free roam" you fly anywhere: drag to look around, W A S D to move.']] }] },
  ball: { label: 'Say who threw and who caught', title: 'Put the ball right', icon: 'target', need: 'replay', places: ({ play, made }) => [
    ...(made ? [{ page: 'replay' as const, q: { play: made.id }, at: [[T('ball'), 'The app looks for the snap, the throw and the catch, and says here what it saw. If it is wrong, click a player on the field, then press "Took the snap", "Caught it now" or "Ran with it".']] as Place['at'] }] : []),
    { page: 'film', q: film(play, 'tag'), tab: 'tag', at: [[T('tag-ball'), 'Mark the "Throw" and the "Catch", and choose who it was: "Passer" and "Thrown to". On plays the app made, you can also do this beside the replay.']] }] },
  people: { label: '', title: 'Players and team', icon: 'players', need: 'plays', places: () => [{ page: 'players', at: [
    ['.side a[href="#/players"], .side a[href="#/team"]', '"Players" shows how each person did and what to work on. "Team" shows which plays work.']] }] },
  send: { label: '', title: 'Print it or send it', icon: 'share', need: 'plays', places: () => [{ page: 'practice', at: [
    ['.side a[href="#/practice"], .side a[href="#/share"]', '"Practice" makes a plan you can print. "Share" makes a report for a phone, and a backup of your work.']] }] },
  bin: { label: 'Delete a game', title: 'Delete a game, or do it again', icon: 'bin', need: 'game', places: ({ play }) => [{ page: 'film', q: { game: play?.gameId }, at: [
    [T('bin'), 'The bin deletes this game, after asking you. "Go through the video again" is beside the plays, once your own video is open.']] }] },

  names: { label: 'Say who is who', title: 'Say who is who', icon: 'players', need: 'plays', places: ({ play }) => [{ page: 'film', q: film(play, 'track'), tab: 'track', at: [
    [T('play'), 'Click a player in the video, then choose their name here. "Join with", "Split here" and "Correct by clicking" fix mistakes.'],
    [T('open'), 'Choose the same video again first. Then open a play and press "Players" to say who is who.']] }] },
  notes: { label: 'Draw and leave a comment', title: 'Draw and leave a comment', icon: 'edit', need: 'plays', places: ({ play }) => [{ page: 'film', q: film(play, 'notes'), tab: 'notes', at: [
    [T('play'), 'Draw on the picture, or write a comment for a player. It also appears in that player\'s report.'],
    [T('open'), 'Choose the same video again first. Then open a play and press "Notes".']] }] },
  again: { label: 'Go through a video again', title: 'Go through a video again', icon: 'repeat', need: 'game', places: ({ made, play }) => [{ page: 'film', q: { game: (made ?? play)?.gameId }, at: [
    [T('again'), 'Press this to build the replays again after the app has been improved. Plays you tagged, named or marked stay.'],
    [T('open'), 'Choose the same video again first. Then "Go through the video again" appears beside the plays.'],
    [T('plays'), 'With your own video open, "Go through the video again" appears above this list.']] }] },
  clip: { label: 'Save a play as a video', title: 'Save a play as a video', icon: 'save', need: 'replay', places: ({ play }) => [{ page: 'replay', q: { play: play?.id }, at: [
    ['[aria-label="Save clip"]', 'Press this to save the replay as a video for the team chat. Keep the page open while it plays.'],
    ['.cams', 'Choose one of the 3D cameras first. Then the "Save clip" button appears next to them.']] }] },
  player: { label: 'See how a player is doing', title: 'How a player is doing', icon: 'players', need: 'plays', places: () => [{ page: 'players', at: [
    [T('player'), 'Click a player to see their speed, their routes and what to work on.'],
    [T('add-player'), 'Add your players here first. Then this page fills itself in from your plays.']] }] },
  team: { label: 'See which plays work', title: 'Which plays work', icon: 'team', need: 'plays', places: () => [{ page: 'team', at: [[T('works'), 'This shows how often each play worked. Switch to "Formation", "Down" or "Defence" to see it another way.']] }] },
  plan: { label: 'Print a practice plan', title: 'Print a practice plan', icon: 'practice', need: 'plays', places: () => [{ page: 'practice', at: [[T('print'), 'The plan is made from your plays. Choose how long you have, then press "Print".']] }] },
  report: { label: 'Send a report to a phone', title: 'Send a report', icon: 'share', need: 'plays', places: () => [{ page: 'share', at: [[T('report'), 'Choose the whole team or one player, then press "Download report". Send the file by message or email.']] }] },
  backup: { label: 'Keep my work safe', title: 'Keep your work safe', icon: 'shield', need: 'own', places: () => [{ page: 'share', at: [[T('backup'), 'Your work is only in this browser. Press "Download backup" after each session, and "Restore a backup" to get it back.']] }] },
} satisfies Record<string, Topic>;
export type TopicId = keyof typeof TOPICS;
export const topic = (id: TopicId): Topic => TOPICS[id];
export const isTopic = (id: unknown): id is TopicId => typeof id === 'string' && Object.hasOwn(TOPICS, id);

/** The tour, in the order a coach uses the app. */
export const TOUR: TopicId[] = ['video', 'plays', 'replay', 'both', 'whatif', 'camera', 'ball', 'people', 'send', 'bin'];
/** "What do you want to do?" */
export const ASKS: [string, TopicId[]][] = [
  ['Video and plays', ['video', 'plays', 'names', 'ball', 'notes', 'again', 'bin']], ['Watching', ['replay', 'both', 'whatif', 'camera', 'clip']],
  ['Players and team', ['player', 'team', 'plan']], ['Send and save', ['report', 'backup']],
];

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** The part of `a` that lies inside `b`, or null. */
export function inside(a: Box, b: Box): Box | null { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y; return w > 1 && h > 1 ? { x, y, w, h } : null; }
/** Where the card goes: beside its target if there is room, otherwise in the corner that hides the least of it. `floor` is taken up at the bottom of the screen. */
export function placeCard(target: Box | null, card: Size, view: Size, floor = 0, gap = 16, edge = 12): { x: number; y: number; covers: number } {
  const H = view.h - floor, fit = (v: number, size: number, room: number) => Math.max(edge, Math.min(v, room - size - edge)), X = (v: number) => fit(v, card.w, view.w), Y = (v: number) => fit(v, card.h, H);
  if (!target) return { x: X((view.w - card.w) / 2), y: Y(H), covers: 0 };
  const t = target, midX = X(t.x + t.w / 2 - card.w / 2), midY = Y(t.y + t.h / 2 - card.h / 2);
  const right = { x: t.x + t.w + gap, y: midY }, left = { x: t.x - gap - card.w, y: midY }, below = { x: midX, y: t.y + t.h + gap }, above = { x: midX, y: t.y - gap - card.h };
  const cover = (p: { x: number; y: number }) => overlap({ ...p, ...card }, t), ok = (p: { x: number; y: number }) => p.x >= edge - 0.5 && p.y >= edge - 0.5 && p.x + card.w <= view.w - edge + 0.5 && p.y + card.h <= H - edge + 0.5;
  const free = (t.h > t.w ? [right, left, below, above] : [below, above, right, left]).find((p) => ok(p) && !cover(p)); if (free) return { ...free, covers: 0 };
  const corners = [[1e6, 1e6], [0, 1e6], [1e6, 0], [0, 0]].map(([x, y]) => ({ x: X(x), y: Y(y) })).map((p) => ({ ...p, covers: cover(p) }));
  return corners.reduce((a, b) => (b.covers < a.covers - 1 ? b : a));
}
