// The real video beside the replay. Both follow one clock, which is the video's own time.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Game, Play, Project } from '../core/types';
import { who } from './bits';
import { OpenVideo, spot } from './Film';
import { useTime, type Source } from './source';
import { go, openProject } from './store';

/** Zoom and slide of the picture, in screen pixels from the middle of the pane. */
export type Look = { z: number; x: number; y: number };
const PLAIN: Look = { z: 1, x: 0, y: 0 };

export function VideoPane({ proj, game, play, source, sel, onPick, look, version }: { proj: Project; game: Game; play: Play; source: Source | null; sel?: string; onPick: (id: string) => void; look: { current: Look }; version: boolean }) {
  const pane = useRef<HTMLDivElement>(null), spotFor = useRef<HTMLDivElement>(null), t = useTime(source), [, redraw] = useState(0), [names, setNames] = useState(true), press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => { if (source) { source.el.classList.add('src'); spotFor.current!.replaceChildren(source.el); } }, [source]);
  useEffect(() => { look.current = PLAIN; redraw((n) => n + 1); }, [source, play.id]);
  const set = (l: Look) => {
    const b = pane.current!.getBoundingClientRect(), w = Math.min(b.width, b.height * source!.aspect), h = w / source!.aspect, z = Math.max(1, Math.min(8, l.z)), rx = Math.max(0, (w * z - b.width) / 2), ry = Math.max(0, (h * z - b.height) / 2);
    look.current = { z, x: Math.max(-rx, Math.min(rx, l.x)), y: Math.max(-ry, Math.min(ry, l.y)) }; redraw((n) => n + 1);
  };
  useEffect(() => {
    const el = pane.current; if (!el || !source) return;
    // Zooms towards the mouse, so the spot under it stays put.
    const wheel = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(), l = look.current, z = Math.max(1, Math.min(8, l.z * Math.exp(-e.deltaY * 0.0016))), k = z / l.z, px = e.clientX - b.left - b.width / 2, py = e.clientY - b.top - b.height / 2; set({ z, x: px - (px - l.x) * k, y: py - (py - l.y) * k }); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, [source]);
  /** Selects the player nearest to the click, measured from the feet up to about head height. */
  const pick = (e: MouseEvent) => {
    if (press.current?.moved || !source || (e.target as Element).closest('button')) return; const b = spotFor.current!.getBoundingClientRect(); let best = 40, id = '';
    for (const k of play.tracks) { const p = spot(k, source.time); if (!p) continue; const dx = e.clientX - b.left - p.x * b.width, dy = e.clientY - b.top - p.y * b.height, tall = b.height * 0.07, d = Math.hypot(dx, dy > 0 ? dy : Math.min(0, dy + tall)); if (d < best) { best = d; id = k.playerId ?? k.id; } }
    if (id) onPick(id);
  };
  if (!source) return <div class="pane vid closed"><OpenVideo game={game} /></div>;
  const l = look.current, H = 1000 / source.aspect, u = 1.5 / Math.sqrt(l.z);
  return (
    <div class="pane vid" ref={pane} style={l.z > 1 ? 'cursor:grab' : ''}
      onPointerDown={(e) => { if (e.button === 0) press.current = { x: e.clientX, y: e.clientY, moved: false }; }}
      onPointerMove={(e) => { const p = press.current; if (!p || !e.buttons) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (!p.moved && Math.hypot(dx, dy) < 5) return; if (!p.moved) pane.current!.setPointerCapture(e.pointerId); press.current = { x: e.clientX, y: e.clientY, moved: true }; set({ ...look.current, x: look.current.x + dx, y: look.current.y + dy }); }}
      onClick={pick} onDblClick={() => set(PLAIN)}>
      <div class="fit" style={`--a:${source.aspect};transform:translate(${l.x}px,${l.y}px) scale(${l.z})`}><div ref={spotFor} />
        {names && <svg class="over" viewBox={`0 0 1000 ${H}`} aria-label="Players on the video">{play.tracks.map((k) => {
          const p = t >= play.start - 0.3 && t <= play.end + 0.3 ? spot(k, t) : null; if (!p) return null;
          const id = k.playerId ?? k.id, on = id === sel, n = who(proj, k.playerId), c = k.side === 'us' ? '#ff7a3d' : k.side === 'them' ? '#5b9bff' : '#fff';
          return <g key={k.id} data-id={id}><ellipse cx={p.x * 1000} cy={p.y * H} rx={13 * u} ry={4.5 * u} fill={on ? '#f2c500' : 'transparent'} fill-opacity=".45" stroke={on ? '#f2c500' : c} stroke-width={(on ? 3.2 : 2) * u} />
            <text x={p.x * 1000} y={p.y * H + 17 * u} text-anchor="middle" font-size={13 * u} font-weight="700" fill="#fff" stroke="#0b1411" stroke-width={3 * u} paint-order="stroke">{n ? n.number || n.name.slice(0, 2) : '?'}</text></g>;
        })}</svg>}</div>
      <span class="tag3d">{version ? 'What really happened' : source.demo ? 'Drawing, not real footage' : 'Real video'}</span>
      {source.demo && <div class="standin"><b>Your real game video plays here.</b> The demo game is made up, so it only has this drawing. <button class="link" onClick={() => openProject('team').then(() => go('film'))}>Open my own game video</button></div>}
      <div class="vtools"><button class="btn" aria-pressed={names} onClick={() => setNames(!names)}>{names ? 'Hide numbers' : 'Show numbers'}</button>{l.z > 1 && <button class="btn" onClick={() => set(PLAIN)}>Whole picture</button>}</div>
    </div>
  );
}
