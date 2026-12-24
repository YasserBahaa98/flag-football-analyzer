import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './icons';
import { playInfo, type PlayInfo } from '../core/analyze';
import { RESULTS, type Play, type Player, type Project } from '../core/types';
import { href } from './store';

export const f1 = (v?: number) => (v === undefined ? '–' : v.toFixed(1));
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export const Jersey = ({ p, xl, xs }: { p?: Player; xl?: boolean; xs?: boolean }) => <span class={`jersey ${p?.side === 'them' ? 'them' : p ? '' : 'none'} ${xl ? 'xl' : xs ? 'xs' : ''}`} aria-hidden="true">{p?.number || '?'}</span>;
export const Stat = ({ v, label }: { v: ComponentChildren; label: string }) => <div class="stat"><b class="num">{v}</b><span>{label}</span></div>;
export const Seg = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => (
  <div class="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
);

/** A button that opens a small panel above it. Closes with Escape, a second press or a click elsewhere. */
export function Menu({ icon, label, title, wide, square, children }: { icon: IconName; label: string; title?: string; wide?: boolean; square?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); };
  }, [open]);
  return <div class="menu" ref={ref}><button class={`btn ${open ? 'on' : ''} ${square ? 'sq' : ''}`} aria-expanded={open} aria-label={square ? label : undefined} title={title ?? (square ? label : undefined)} onClick={() => setOpen(!open)}><Icon n={icon} />{!square && label}</button>{open && <div class={`pop ${wide ? 'wide' : ''}`} role="group" aria-label={label}>{children}</div>}</div>;
}

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} class={wide ? 'wide' : ''} onClose={onClose} aria-label={title}><div class="stack"><h2>{title}</h2>{children}</div></dialog>;
}

export const playNumber = (proj: Project, play: Play) => proj.plays.filter((p) => p.gameId === play.gameId).sort((a, b) => a.start - b.start).indexOf(play) + 1;
export const who = (proj: Project, id?: string) => proj.players.find((p) => p.id === id);
export function playTitle(proj: Project, play: Play) { return `Play ${playNumber(proj, play)}${play.call ? `: ${play.call}` : ''}`; }
/** The score, clock and down the video itself showed when the play began. */
export function onBoard(p: Play): string | undefined {
  const b = p.auto?.board; if (!b) return undefined; const l = [b.score && `${b.score[0]}–${b.score[1]}`, b.clock !== undefined && `${Math.floor(b.clock / 60)}:${String(b.clock % 60).padStart(2, '0')} on the clock`, p.down && `${['1st', '2nd', '3rd', '4th'][p.down - 1]} down`].filter(Boolean); return l.length ? l.join(', ') : undefined;
}
export function outcome(proj: Project, i: PlayInfo) {
  const p = i.play;
  if (!p.result) return 'Not tagged';
  return `${RESULTS[p.result]}${p.touchdown ? ', touchdown' : i.gain !== undefined && p.result !== 'incomplete' && p.result !== 'interception' ? `, ${i.gain} yd` : ''}`;
}
export const Success = ({ i }: { i: PlayInfo }) => (i.success === undefined ? null : <span class={`chip ${i.success ? 'good' : 'bad'}`}>{i.success ? '✓ Success' : '✕ Stopped'}</span>);

export function PlayLinks({ proj, plays, max = 6, player }: { proj: Project; plays: Play[]; max?: number; player?: string }) {
  return <span class="row" style="gap:6px">{plays.slice(0, max).map((p) => (
    <a key={p.id} class="btn sm" href={href('replay', { play: p.id, player })} title={outcome(proj, playInfo(proj, p))}>
      {proj.games.length > 1 ? `G${proj.games.findIndex((g) => g.id === p.gameId) + 1} ` : ''}Play {playNumber(proj, p)}</a>))}
    {plays.length > max && <span class="muted small">and {plays.length - max} more</span>}</span>;
}

/** One small tooltip shared by every chart: anything with data-tip shows it. */
export function Tips() {
  useEffect(() => {
    const tip = document.getElementById('tip')!;
    const show = (e: Event) => {
      const t = (e.target as Element).closest?.('[data-tip]');
      if (!t) { tip.style.display = 'none'; return; }
      tip.textContent = t.getAttribute('data-tip'); tip.style.display = 'block';
      const r = t.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
      tip.style.top = `${r.top > 50 ? r.top - tip.offsetHeight - 6 : r.bottom + 6}px`;
    };
    document.addEventListener('mouseover', show); document.addEventListener('focusin', show);
    return () => { document.removeEventListener('mouseover', show); document.removeEventListener('focusin', show); };
  }, []);
  return <div id="tip" role="tooltip" />;
}

export function download(name: string, data: string | Blob, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Whether running lines are drawn calm or exactly as tracked. Remembered on this device. */
export const smoothLines = (set?: boolean): boolean => { try { if (set !== undefined) localStorage.setItem('ffa-lines', set ? 'smooth' : 'exact'); return localStorage.getItem('ffa-lines') !== 'exact'; } catch { return set ?? true; } };
