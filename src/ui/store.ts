import { useEffect, useState } from 'preact/hooks';
import { invalidate } from '../core/analyze';
import { mendPassers } from '../core/ball';
import { gameFromFile, oldAutoName } from '../core/name';
import { placePlays } from '../core/place';
import { emptyProject, type Play, type Project } from '../core/types';
import { demoProject } from '../demo/demo';

let project: Project = emptyProject();
let saveState: 'saved' | 'saving' | 'failed' = 'saved';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const undoStack: { project: string; play: Play }[] = [];

export const getProject = () => project;
export const getSaveState = () => saveState;

export function useStore(): Project {
  const [, set] = useState(0);
  useEffect(() => { const l = () => set((n) => n + 1); listeners.add(l); l(); return () => { listeners.delete(l); }; }, []);
  return project;
}

function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('flag-football-analyzer', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projects');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function read(id: string): Promise<Project | undefined> {
  const d = await db();
  return new Promise((ok, no) => { const r = d.transaction('projects').objectStore('projects').get(id); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
async function write(p: Project) {
  const d = await db();
  return new Promise<void>((ok, no) => { const t = d.transaction('projects', 'readwrite'); t.objectStore('projects').put(p, p.id); t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}

let timer = 0;
export async function flush() {
  clearTimeout(timer);
  if (saveState !== 'saving') return;
  try { await write(project); saveState = 'saved'; } catch (e) { console.error(e); saveState = 'failed'; }
  notify();
}
function touched() { saveState = 'saving'; clearTimeout(timer); timer = window.setTimeout(flush, 500); notify(); }

/** Puts a game's plays where they belong on the pitch. Also mends plays saved before the app could do that. */
export function placeGame(p: Project, id: string) { const l = placePlays(p.plays.filter((q) => q.gameId === id), p.field); l.forEach((q) => invalidate(q)); return l.length > 0; }

/** Change anything in the project. `recount` is only left out when no existing play changes: a replay on screen then stays as it is. */
export function edit(fn: (p: Project) => void, recount = true) { fn(project); if (recount) invalidate(); touched(); }

/** Change one play; can be undone. */
export function editPlay(id: string, fn: (p: Play) => void) {
  const play = project.plays.find((p) => p.id === id);
  if (!play) return;
  undoStack.push({ project: project.id, play: structuredClone(play) });
  if (undoStack.length > 60) undoStack.shift();
  fn(play); invalidate(play); touched();
}
export const canUndo = () => undoStack.some((u) => u.project === project.id);
/** Takes back the last change and says which play it was on, so that play can be shown. */
export function undo(): string | undefined {
  const last = undoStack.pop();
  if (!last || last.project !== project.id) return;
  const i = project.plays.findIndex((p) => p.id === last.play.id);
  if (i >= 0) { project.plays[i] = last.play; invalidate(); touched(); return last.play.id; }
}

export async function openProject(id: 'team' | 'demo') {
  await flush();
  const saved = await read(id).catch(() => undefined);
  project = saved ?? (id === 'demo' ? demoProject() : emptyProject());
  project.games.forEach((g) => { if (g.video && oldAutoName(g.name)) g.name = gameFromFile(g.video.name).name; });
  localStorage.setItem('ffa-open', id);
  saveState = 'saved'; undoStack.length = 0; const placed = project.games.filter((g) => placeGame(project, g.id)).length; mendPassers(project); invalidate(); if (placed) touched(); else notify();
}
export function replaceProject(p: Project) { project = p; undoStack.length = 0; p.games.forEach((g) => placeGame(p, g.id)); mendPassers(p); localStorage.setItem('ffa-open', p.id); invalidate(); touched(); }
export const resetDemo = () => replaceProject(demoProject());
export const teamHasWork = async () => { const p = await read('team').catch(() => undefined); return !!p && (p.games.length > 0 || p.players.length > 0); };
export const lastOpen = () => localStorage.getItem('ffa-open') as 'team' | 'demo' | null;

window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
window.addEventListener('beforeunload', (e) => { if (saveState !== 'saved') { void flush(); e.preventDefault(); } });

// ---- Pages live in the address after "#", so the back button works.
export type Page = 'home' | 'film' | 'replay' | 'players' | 'team' | 'practice' | 'share';
export function readRoute(): { page: Page; q: URLSearchParams } {
  const [page, q] = location.hash.replace(/^#\/?/, '').split('?');
  return { page: (page || 'home') as Page, q: new URLSearchParams(q) };
}
export const href = (page: Page, q: Record<string, string | undefined> = {}) => {
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  return `#/${page}${s ? `?${s}` : ''}`;
};
export const go = (page: Page, q: Record<string, string | undefined> = {}) => { location.hash = href(page, q); };
export function useRoute() {
  const [r, set] = useState(readRoute);
  useEffect(() => { const l = () => set(readRoute()); addEventListener('hashchange', l); l(); return () => removeEventListener('hashchange', l); }, []);
  return r;
}
