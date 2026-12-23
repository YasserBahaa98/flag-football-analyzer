import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlayInfo, PlayerInPlay } from '../core/analyze';
import { ballAt, course, nearestOpponent, spaceAt, type Ball } from '../core/ball';
import { GAP, sharpness } from '../core/care';
import { calm } from '../core/line';
import { cycleLength, gait, stepAt, type Step } from '../core/gait';
import { at, between, type Sample } from '../core/motion';
import { apart, duels, runnerAt, type Duel, type Shift } from '../core/duel';
import type { Field, Project, Pt } from '../core/types';
import { isUnseen, parts, standIn } from '../core/unseen';
import { glide, type Stand } from './glide';
import { Figure, football, KITS, type Pose } from './figure';
import { rail, type Rail } from './rail';
import { ground, groundMarks, HAZE, sky, SUN, surroundings } from './scenery';

export type CamMode = 'free' | 'side' | 'above' | 'qb' | 'defence' | 'follow' | 'eyes' | 'roam';
export type Placed = Pt & { heading: number };
/** A coach's own version of the play: who was moved, and from which moment. */
export type Version = { info: PlayInfo; from: Record<string, number> };
export type RouteMode = 'offence' | 'all' | 'none';
const ROUTE = { us: 0xffa270, them: 0x8fbcff }, PLATE = { us: '#c23f0b', them: '#1f56b5' }, RING = { us: 0xff7a3a, them: 0x5b9bff }, MINE = 0xff6fdc;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const bump = (t: number, a: number, peak: number, b: number) => (t <= a || t >= b ? 0 : ease(t < peak ? (t - a) / (peak - a) : (b - t) / (b - peak)));

type Actor = { p: PlayerInPlay; /** Where they are drawn, also while nobody sees them. */ shown: Sample[]; fig: Figure; steps: Step[]; plate: T.Sprite; ring: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; foot: T.Mesh; beam: T.Mesh; route: T.Group; mat: T.ShaderMaterial; number: string; name: string; key: string };
/** A short message at the player it is about, with a ring that spreads on the grass. */
type Sign = { t: number; long: number; id?: string; /** Shown there instead when the picture is seen through the player's own eyes. */ other?: string; at?: Pt; label: T.Sprite; ring: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> };
type View = { pos: T.Vector3; look: T.Vector3; up: T.Vector3; fov: number };

/** Where the coach put the camera, seen from the ball: `ahead` counts the way the offence goes, so it also fits a play that goes the other way. */
export type Spot3 = { mode: 'free' | 'roam'; ahead: number; up: number; z: number; look: { ahead: number; up: number; z: number }; yaw: number; pitch: number };

type Label = { tex: T.Texture; ratio: number };
/** A name plate with a small pointer below, dark for someone who is not seen in the video. `side` adds a second, differently coloured part, used for yards of space. */
function label(text: string, bg: string, side?: { text: string; bg: string; ink: string }, dark = false): Label {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '700 48px "Barlow Condensed", sans-serif', H = 80, P = 6; g.font = font;
  const w1 = Math.max(66, Math.ceil(g.measureText(text).width) + 34), w2 = side ? Math.ceil(g.measureText(side.text).width) + 28 : 0, w = w1 + w2 + 2 * P, tip = P + w1 / 2; c.width = w; c.height = H;
  const shape = () => { g.beginPath(); g.roundRect(P, P, w1 + w2, 56, 15); g.moveTo(tip - 10, 61); g.lineTo(tip, 73); g.lineTo(tip + 10, 61); g.closePath(); };
  g.shadowColor = 'rgba(0,16,8,.6)'; g.shadowBlur = 6; g.shadowOffsetY = 1; g.fillStyle = dark ? '#1c2a25' : bg; shape(); g.fill(); g.shadowColor = 'transparent';
  if (side) { g.save(); g.beginPath(); g.roundRect(P, P, w1 + w2, 56, 15); g.clip(); g.fillStyle = side.bg; g.fillRect(P + w1, 0, w2 + P, 70); g.restore(); }
  const shine = g.createLinearGradient(0, P, 0, 62); shine.addColorStop(0, 'rgba(255,255,255,.2)'); shine.addColorStop(0.5, 'rgba(255,255,255,0)'); g.fillStyle = shine; g.beginPath(); g.roundRect(P, P, w1, 56, side ? [15, 0, 0, 15] : 15); g.fill();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text, P + w1 / 2, 37); if (side) { g.fillStyle = side.ink; g.fillText(side.text, P + w1 + w2 / 2 - 2, 37); }
  if (dark) { g.strokeStyle = bg; g.lineWidth = 6; g.beginPath(); g.roundRect(P + 3, P + 3, w1 + w2 - 6, 50, 12); g.stroke(); }
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; return { tex, ratio: w / H };
}
const sprite = (l: Label) => { const s = new T.Sprite(new T.SpriteMaterial({ map: l.tex, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false })); s.userData.ratio = l.ratio; s.center.set(0.5, 0); return s; };

/** A flat strip on the grass. The part already run glows, the part to come is a faint dashed line. */
function ribbon(pts: { v: T.Vector3; t: number }[], width: number, mat: T.Material, arrow = true) {
  const pos: number[] = [], time: number[] = [], edge: number[] = [], long: number[] = [], idx: number[] = []; let len = 0; width *= 1.5; // the edges fade out, so the visible line keeps its width
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)].v, b = pts[Math.min(pts.length - 1, i + 1)].v, d = b.clone().sub(a).setY(0).normalize(), nx = -d.z * width / 2, nz = d.x * width / 2; if (i) len += p.v.distanceTo(a);
    pos.push(p.v.x + nx, p.v.y, p.v.z + nz, p.v.x - nx, p.v.y, p.v.z - nz); time.push(p.t, p.t); edge.push(1, -1); long.push(len, len);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  if (arrow && pts.length > 3) {
    const e = pts[pts.length - 1], d = e.v.clone().sub(pts[pts.length - 4].v).setY(0).normalize(), w = width * 1.45, n = pos.length / 3;
    pos.push(e.v.x - d.z * w, e.v.y, e.v.z + d.x * w, e.v.x + d.z * w, e.v.y, e.v.z - d.x * w, e.v.x + d.x * w * 1.7, e.v.y, e.v.z + d.z * w * 1.7); time.push(e.t, e.t, e.t); edge.push(0, 0, 0); long.push(0, 0, 0); idx.push(n, n + 1, n + 2);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(time, 1)); g.setAttribute('aE', new T.Float32BufferAttribute(edge, 1)); g.setAttribute('aL', new T.Float32BufferAttribute(long, 1)); g.setIndex(idx);
  const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
}
/** `fade` is how quickly the line dims behind the runner; it never drops below `rest`. */
const ribbonMat = (color: number, faint = 0.3, solid = 0.95, fade = 0.9, rest = 0.62) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: new T.Color(color) }, uF: { value: faint }, uS: { value: solid }, uK: { value: fade }, uR: { value: rest } },
  vertexShader: 'attribute float aT,aE,aL; varying float vT,vE,vL; void main(){ vT=aT; vE=aE; vL=aL; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform float uT,uF,uS,uK,uR; uniform vec3 uC; varying float vT,vE,vL;
    void main(){ float side=1.-smoothstep(.5,1.,abs(vE)), now=exp(-max(0.,uT-vT)*uK), dash=smoothstep(.0,.08,fract(vL*1.35))*(1.-smoothstep(.56,.64,fract(vL*1.35)));
      if(vL==0.) dash=1.; vec3 c=mix(uC,vec3(1.),vT<=uT ? .45*now*(1.-abs(vE)) : 0.);
      gl_FragColor=vec4(c, side*(vT<=uT ? uS*mix(uR,1.,now) : uF*dash)); if(gl_FragColor.a<.01) discard;\n#include <colorspace_fragment>\n}`,
});

/** The field with world units in yards: x along the field, z toward the camera side, y up. */
export class Scene3D {
  private scene = new T.Scene(); private cam = new T.PerspectiveCamera(45, 16 / 9, 0.1, 600);
  private gl: T.WebGLRenderer; private orbit: OrbitControls; private actors: Actor[] = [];
  private ball = football(); private group = new T.Group(); private sun = new T.DirectionalLight(0xfff0d6, 3); private ro: ResizeObserver;
  private flight: { mesh: T.Mesh; mat: T.ShaderMaterial; a: T.Vector3; b: T.Vector3 } | null = null;
  private gaps: { line: T.Mesh; mat: T.MeshBasicMaterial }[] = []; private plates = new Map<string, Label>();
  private rail!: Rail; private info!: PlayInfo; private real!: PlayInfo; private version: Version | null = null; private air = new T.Group(); private mine = new T.Group(); private t = 0; private raf = 0; private gone = false; private W = 1; private H = 1;
  private move: { from: Stand; to?: Stand; t0: number } | null = null; private freeSet = false; /** The view was turned by hand. */ private turned = false; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private duels: Duel[] = []; private aside: (k: number, t: number) => Shift = () => ({ x: 0, y: 0 }); private signs: Sign[] = [];
  /** Something changed, so a new picture is needed. Without this nothing is drawn and nothing runs: a replay that stands still costs the graphics card nothing. */
  private need = false; private get dirty() { return this.need; } private set dirty(v: boolean) { this.need = v; if (v) this.wake(); }
  private inSight = true; private sight?: IntersectionObserver; private broken = false; private falls = 0; private last = 0; private sharp = 2;
  /** The graphics card was taken away and did not come back. */ onLost?: () => void;
  mode: CamMode = 'free'; follow?: string; routes: RouteMode = 'offence'; space = false; smooth = true;
  private board: Map<string, Placed> | null = null; private drag: { a: Actor; pts: Pt[]; from: Pt; grip: T.Vector3; dist: number; live?: T.Mesh } | null = null;
  private yaw = 0; private pitch = 0; private held = new Set<string>(); private clock = performance.now();
  /** Players can be dragged while the replay is paused. */ canDrag = true;
  onMove?: (id: string, line: Pt[]) => void; onGrab?: () => void;
  /** Called after each new picture, used when saving a clip. */ onFrame?: (c: HTMLCanvasElement) => void;
  onPick?: (id: string) => void;

  constructor(private host: HTMLElement, private field: Field, private proj: Project) {
    this.gl = new T.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.toneMapping = T.NeutralToneMapping; this.gl.toneMappingExposure = 1.02;
    this.gl.domElement.setAttribute('role', 'img'); this.gl.domElement.setAttribute('aria-label', '3D replay of the play');
    host.prepend(this.gl.domElement);
    // A weak cool light from behind separates the players from the grass.
    const back = new T.DirectionalLight(0xbcdcff, 0.9); back.position.set(30, 16, -40);
    this.scene.fog = new T.Fog(HAZE, 60, 300);
    this.scene.add(new T.HemisphereLight(0xd6e8ff, 0x6d8450, 1.75), this.sun, back, this.sun.target, this.group, this.air, this.mine, this.ball);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02; this.sun.shadow.radius = 3;
    this.scene.add(sky(field.length / 2), ground(field, proj.teamName), surroundings(field));
    this.orbit = new OrbitControls(this.cam, this.gl.domElement);
    Object.assign(this.orbit, { maxPolarAngle: Math.PI / 2 - 0.04, minDistance: 3, maxDistance: 60, enableDamping: !this.calm, dampingFactor: 0.09 });
    this.orbit.addEventListener('change', () => { this.dirty = true; }); this.orbit.addEventListener('start', () => { this.turned = true; });
    this.picking();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.sight = new IntersectionObserver((l) => { this.inSight = l[l.length - 1].isIntersecting; if (this.inSight) this.wake(); }); this.sight.observe(host);
    // The driver started again, or the browser took the card away. Nothing is sent until it is back; the second time the replay gives up.
    const el = this.gl.domElement; el.addEventListener('webglcontextlost', (e) => { if (this.gone) return; e.preventDefault(); this.broken = true; cancelAnimationFrame(this.raf); this.raf = 0; const n = ++this.falls; setTimeout(() => { if (!this.gone && this.broken && n === this.falls) this.onLost?.(); }, n > 1 ? 0 : 6000); });
    el.addEventListener('webglcontextrestored', () => { this.broken = false; this.dirty = true; });
    this.wake();
  }
  /** Runs only while there is something to do, and never faster than `GAP`. */
  private wake() { if (!this.raf && !this.gone && !this.broken) { if (performance.now() - this.last > 100) this.clock = performance.now(); this.raf = requestAnimationFrame(this.loop); } }
  private loop = (now: number) => {
    this.raf = 0; if (this.gone || this.broken) return; if (!this.inSight && !this.onFrame) return;
    if (now - this.last < GAP) return this.wake(); this.last = now;
    if (this.mode === 'free' && !this.move) this.orbit.update(); this.roam(); if (this.need || this.move) this.draw();
    if (this.move || (this.mode === 'roam' && this.held.size)) this.wake();
  };

  private at = (x: number, y: number, h = 0) => new T.Vector3(x, h, this.field.width / 2 - y);
  private spot = (p: Pt, h = 0) => this.at(p.x, p.y, h);

  /** Painted on the grass, readable from the camera's side of the field. */
  private paint(text: string, x: number, z: number, size: number, color: string) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d')!; g.font = '700 84px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 128, 52, 250);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(size * 2.67, size), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); this.group.add(m);
  }

  load(info: PlayInfo) {
    this.clear(); this.info = this.real = info;
    const { play, los } = info, dir = play.dir, f = this.field, half = f.width / 2, m = play.moments, snap = m.snap ?? play.start, end = m.pull ?? play.end;
    const strip = (x: number, color: number, w: number, o = 1) => { const l = new T.Mesh(new T.PlaneGeometry(w, f.width), new T.MeshBasicMaterial({ color, transparent: o < 1, opacity: o, depthWrite: false })); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.015, 0); this.group.add(l); };
    if (los !== null) {
      strip(los, 0xffd21a, 0.6, 0.16); strip(los, 0xffd21a, 0.15);
      for (let d = 5; d <= 25; d += 5) { const x = los + dir * d; if (x < 0.5 || x > f.length - 0.5) break; for (const z of [half - 0.35, -half + 0.35]) { const tick = new T.Mesh(new T.PlaneGeometry(0.1, 0.7), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false })); tick.rotation.x = -Math.PI / 2; tick.position.set(x, 0.015, z); this.group.add(tick); } this.paint(String(d), x, half - 1.6, 1.25, 'rgba(255,255,255,.62)'); this.paint(String(d), x, -half + 1.6, 1.25, 'rgba(255,255,255,.62)'); }
      const gain = play.toGo ? los + dir * play.toGo : null, goal = dir > 0 ? f.length - f.endzone : f.endzone;
      if (gain !== null && Math.abs(gain - goal) > 0.6 && (goal - gain) * dir > 0) { strip(gain, 0xffffff, 0.7, 0.13); strip(gain, 0xffffff, 0.18, 0.85); this.paint('1st down', gain, half + 1, 1.1, '#fff'); }
    }
    this.actors = info.players.map((p) => {
      const who = this.proj.players.find((q) => q.id === p.id), number = who?.number || '?', fig = new Figure(KITS[p.side], number);
      const plate = sprite(this.plate(number, p.side)); plate.renderOrder = 10;
      const flat = (map: T.Texture, size: number, y: number, o: T.MeshBasicMaterialParameters = {}) => { const m = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...o })); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
      const pic = groundMarks(), foot = flat(pic.shadow, 1.5, 0.018), ring = flat(pic.ring, 1.55, 0.03, { color: RING[p.side], toneMapped: false });
      const beam = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 2.7, 28, 1, true).translate(0, 1.35, 0), new T.MeshBasicMaterial({ map: pic.beam, color: 0xffd21a, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false })); beam.visible = false;
      const mat = ribbonMat(ROUTE[p.side]), route = new T.Group();
      this.group.add(fig.root, plate, foot, ring, beam, route);
      return { p, fig, steps: [], shown: p.path, plate, ring, foot, beam, route, mat, number, name: who ? `${number === '?' ? '' : `${number} `}${who.name}` : 'Unnamed', key: '' };
    });
    for (const _ of this.actors) { const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), line = new T.Mesh(new T.PlaneGeometry(1, 0.13).rotateX(-Math.PI / 2), mat); line.visible = false; this.group.add(line); this.gaps.push({ line, mat }); }
    this.routesOnGrass(); this.wire(info);
    const xs = info.players.flatMap((q) => between(q.path, snap, end).map((s) => s.x)), mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : f.length / 2;
    this.sun.target.position.set(mid, 0, 0); this.sun.position.copy(SUN).setX(mid + SUN.x); const w = Math.max(24, xs.length ? (Math.max(...xs) - Math.min(...xs)) / 2 + 6 : 24);
    Object.assign(this.sun.shadow.camera, { left: -w, right: w, top: 24, bottom: -24, near: 5, far: 95 }); this.sun.shadow.camera.updateProjectionMatrix();
    this.freeSet = false; this.resize();
  }

  /** The real play's running lines, smoothed or exactly as tracked. */
  private routesOnGrass() {
    const { play } = this.real, snap = play.moments.snap ?? play.start, end = play.moments.pull ?? play.end;
    for (const a of this.actors) {
      a.route.children.forEach((o) => (o as T.Mesh).geometry.dispose()); a.route.clear(); const q = this.real.players.find((p) => p.id === a.p.id)!, pts = this.dots(between(q.path, snap, end), 0.035, 0.22);
      if (pts.length < 5) continue; const wide = q.side === play.offense ? 0.2 : 0.11;
      // Where nobody saw them the line is only a row of dashes.
      const add = (l: typeof pts, w: number, tip = false) => { if (l.length > 1) a.route.add(ribbon(l, w, a.mat, tip)); };
      parts(pts, q).forEach(({ lost, line }, i, all) => { if (lost) for (let n = 1; n < line.length; n += 3) add(line.slice(n, n + 2), wide * 0.8); else add(line, wide, i === all.length - 1); });
    }
  }
  private dots(l: (Pt & { t: number })[], h: number, gap: number) { const pts: { v: T.Vector3; t: number }[] = []; for (const s of this.smooth ? calm(l) : l) { const v = this.spot(s, h); if (!pts.length || pts[pts.length - 1].v.distanceTo(v) > gap) pts.push({ v, t: s.t }); } return pts; }
  private pinkLines() {
    this.empty(this.mine); const v = this.version;
    for (const [id, fork] of Object.entries(v?.from ?? {})) this.mine.add(this.line(between(v!.info.players.find((p) => p.id === id)!.path, fork, Infinity)));
  }

  /** Work out movement and ball flight for one version of the play, keeping the players themselves. */
  private wire(info: PlayInfo) {
    this.info = info; const { play } = info, dir = play.dir, f = this.field, m = this.marks(), snap = m.snap ?? play.start;
    const watch = (p: PlayerInPlay) => (t: number, s: Pt): Pt | null => {
      // Straight ahead, towards the other team. It counts whenever nobody knows where the ball is.
      const down = { x: s.x + (p.side === play.offense ? dir : -dir) * 15, y: s.y };
      if (p.side === play.offense) {
        if (t < snap) return down;
        if (p.id === play.passerId) { if (m.throw !== undefined && t > m.throw - 0.7 && t < m.throw + 0.6) { const g = info.players.find((q) => q.id === play.targetId), e = g && at(g.path, m.catch ?? m.throw + 0.9, 1); if (e) return e; } return down; }
      }
      // Once the ball is no longer shown, they keep watching whoever had it last.
      const b = ballAt(info, t, f) ?? (p.id === play.passerId ? null : at(info.players.find((q) => q.id === play.passerId)?.path ?? [], t, 99)); return b && (b as Ball).by !== p.id ? b : down;
    };
    for (const a of this.actors) {
      const p = info.players.find((q) => q.id === a.p.id); if (!p) continue; a.p = p; const offence = p.side === play.offense;
      // Defenders keep their eyes on the ball and backpedal until they have to run: until the pass is thrown, or bit by bit from one to
      // three seconds after the snap when no pass was marked. A fixed moment would make all of them turn around at once.
      const thrown = m.throw ?? m.catch, end = (t: number) => (thrown !== undefined ? +(t >= thrown) : clamp((t - snap - 1) / 2));
      a.shown = standIn(p.path, play.start, play.end, f); a.steps = gait(a.shown, watch(p), (t) => { const k = end(t); return !offence ? [mix(3.2, 0.8, k), mix(5.6, 2.2, k)] : p.id === play.passerId ? [3.5, 5.5] : [0.8, 2.2]; });
    }
    this.rail = rail(info, this.actors.map((a) => a.shown), f); this.empty(this.air); this.flight = null; this.duels = duels(info, f); this.aside = apart(this.actors.map((a) => a.shown), play.start, play.end); this.airPath(snap); this.signUp(); this.dirty = true;
  }
  private empty(g: T.Group) { g.traverse((o) => { const m = o as T.Mesh; m.geometry?.dispose(); (m.material as T.Material | undefined)?.dispose?.(); }); g.clear(); }

  /** Show the coach's own version, or the real play again with null. */
  show(v: Version | null) {
    if (v === this.version) return; this.version = v; this.wire(v?.info ?? this.real); this.pinkLines();
    this.dirty = true;
  }
  private line(l: (Pt & { t: number })[]) { return ribbon(this.dots(l, 0.045, 0.18), 0.24, ribbonMat(MINE, 0.4, 1), true); }
  /** Players shown where the coach put them, instead of where they are at this moment. */
  setBoard(b: Map<string, Placed> | null) { this.board = b; this.dirty = true; }

  /** The key moments, with a guessed throw when only the catch was marked. */
  private marks() { const m = this.info.play.moments, c = course(this.info, this.field); return { ...m, throw: this.info.play.result === 'run' ? m.throw : c?.thrown }; }

  /** The curve of the pass, from the thrower's hand to the catcher's hands. */
  private airPath(snap: number) {
    const { info } = this, m = this.marks(); if (m.throw === undefined || m.throw < snap) return;
    const land = m.catch ?? m.throw + 0.9, a = ballAt(info, m.throw + 1e-3, this.field), b = ballAt(info, land - 1e-3, this.field); if (!a || !b || a.k === undefined) return;
    this.poseAll(m.throw - 1e-3); const passer = this.actors.find((q) => q.p.id === info.play.passerId), start = passer ? passer.fig.hand(1) : this.spot(a, a.z);
    const stop = this.spot(b, b.z), A = start.clone().sub(this.spot(a, a.z)), pts: { v: T.Vector3; t: number }[] = [];
    this.flight = { a: A, b: new T.Vector3(), mesh: null!, mat: ribbonMat(0xfff3c4, 0.2, 0.95, 3.2, 0.16) };
    for (let i = 0; i <= 40; i++) { const t = m.throw + ((land - m.throw) * i) / 40, q = ballAt(info, Math.min(land - 1e-3, Math.max(m.throw + 1e-3, t)), this.field); if (q) pts.push({ v: this.spot(q, q.z).addScaledVector(A, 1 - (q.k ?? 1)), t }); }
    // Two crossed strips, so the curve can be seen from every side.
    const curve = new T.CatmullRomCurve3(pts.map((p) => p.v)), tube = new T.TubeGeometry(curve, 60, 0.045, 6), n = tube.attributes.position.count, time = new Float32Array(n);
    for (let i = 0; i < n; i++) time[i] = m.throw + (land - m.throw) * (Math.floor(i / 7) / 60);
    tube.setAttribute('aT', new T.BufferAttribute(time, 1)); this.flight.mesh = new T.Mesh(tube, this.flight.mat); this.air.add(this.flight.mesh);
    const spot = new T.Mesh(new T.RingGeometry(0.35, 0.45, 32), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })); spot.rotation.x = -Math.PI / 2; spot.position.set(stop.x, 0.025, stop.z); spot.name = 'landing'; this.air.add(spot);
  }

  /** The key moments, written where they happen. A question mark means that the app read it from the video and is not certain. */
  private signUp() {
    this.signs.forEach((s) => { this.group.remove(s.label, s.ring); s.label.material.map?.dispose(); s.label.material.dispose(); s.ring.geometry.dispose(); s.ring.material.dispose(); }); this.signs = [];
    const { info } = this, p = info.play, m = p.moments, num = (id: string) => this.actors.find((a) => a.p.id === id)!.number, side = (id: string) => this.actors.find((a) => a.p.id === id)!.p.side, has = (id?: string) => (this.actors.some((a) => a.p.id === id) ? id : undefined);
    const open = !!p.auto && !p.auto.agreed, doubt = open && p.auto!.doubts.includes('ball') ? '?' : '', dark = '#14201b';
    const add = (t: number, long: number, id: string | undefined, l: Label, color: number, at?: Pt, other?: string) => {
      if (!id && !at) return; const label = sprite(l); label.renderOrder = 12; label.visible = false; label.material.transparent = true; const ring = new T.Mesh(new T.PlaneGeometry(1.6, 1.6), new T.MeshBasicMaterial({ map: groundMarks().ring, color, transparent: true, depthWrite: false, toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.visible = false; this.group.add(label, ring); this.signs.push({ t, long, id, other, at, label, ring });
    };
    if (p.result !== 'run' && m.throw !== undefined) add(m.throw, 0.8, has(p.passerId), label(`Throw${doubt}`, dark), 0xfff3c4);
    if (m.catch !== undefined && p.result !== 'run') {
      const b = ballAt(info, m.catch + 1e-3, this.field), by = has(b?.by);
      if (p.result === 'incomplete') { const q = ballAt(info, m.catch - 1e-3, this.field); if (q) add(m.catch, 1.4, undefined, label(`Not caught${doubt}`, '#8c2f1b'), 0xff8a6a, q); }
      else if (p.result === 'interception') add(m.catch, 1.8, by, label(`Intercepted${doubt}`, '#8c2f1b'), 0xff8a6a); else add(m.catch, 1.1, by, label(`Catch${doubt}`, '#1c6b3c'), 0x9cf0b4);
    }
    for (const d of this.duels) if (d.kind === 'past') add(d.t + 0.12, 1.1, d.on, label('Got past', '#1c6b3c', { text: num(d.by), bg: PLATE[side(d.by)], ink: '#fff' }), 0x9cf0b4, undefined, d.by);
    if (m.pull !== undefined) { const d = this.duels.find((q) => q.kind === 'pull'), ask = info.ending === 'pull' ? '?' : ''; add(m.pull, 2.4, d?.on ?? has(runnerAt(info, m.pull, this.field)), label(`Flag pulled${ask}`, dark, d && { text: `by ${num(d.by)}`, bg: '#ffd21a', ink: '#2a2200' }), 0xffd21a, undefined, d?.by); this.signs.forEach((s) => { if (s.t < m.pull! && s.t + s.long > m.pull!) s.long = Math.max(0.2, m.pull! - s.t); }); }
    if (p.touchdown) { const t = this.scored(); if (t !== null) add(t, 3, has(this.runner()), label(info.ending === 'goal' ? 'In the end zone' : 'Touchdown', '#1c6b3c'), 0x9cf0b4); }
  }
  private runner() { const { play: p } = this.info; return ballAt(this.info, (p.moments.pull ?? p.end) - 1e-3, this.field)?.by; }
  /** When the runner crossed the goal line, if that was seen. */
  private scored(): number | null {
    const { info, field: f } = this, p = info.play, id = this.runner(), q = info.players.find((k) => k.id === id); if (!p.touchdown || !q || q.side !== p.offense) return null;
    const goal = p.dir > 0 ? f.length - f.endzone : f.endzone, s = between(q.path, p.moments.catch ?? p.moments.snap ?? p.start, p.end).find((k) => (k.x - goal) * p.dir >= 0); return s ? s.t : null;
  }

  private plate(text: string, side: 'us' | 'them', yards?: number, dark = false): Label {
    const gap = yards === undefined ? '' : yards.toFixed(1), key = `${text}|${side}|${gap}|${dark}`; let l = this.plates.get(key);
    if (!l) { const open = Number(gap) >= 4, tight = Number(gap) < 2; l = label(text, PLATE[side], gap ? { text: `${gap} yd`, bg: open ? '#dff5e4' : tight ? '#3a1410' : '#fff0b8', ink: open ? '#0f4a2c' : tight ? '#ffd5c8' : '#4a3600' } : undefined, dark); this.plates.set(key, l); }
    return l;
  }

  setTime(t: number) { this.t = t; this.dirty = true; }
  set(o: { routes?: RouteMode; space?: boolean; smooth?: boolean }) { const redraw = o.smooth !== undefined && o.smooth !== this.smooth && !!this.info; Object.assign(this, o); if (redraw) { this.routesOnGrass(); this.pinkLines(); } this.dirty = true; }

  setMode(mode: CamMode, follow?: string) {
    const was = this.mode, same = mode === was && (follow === this.follow || !['follow', 'eyes'].includes(mode)), first = !this.freeSet, stand = (): Stand => ({ pos: this.cam.position.clone(), q: this.cam.quaternion.clone(), fov: this.cam.fov }), from = stand();
    this.mode = mode; this.follow = follow; this.orbit.enabled = mode === 'free';
    if (mode === 'roam' && !same) {
      // Free roam starts from the current view. From straight above there is no "ahead", so it comes down behind the play.
      const d = this.cam.getWorldDirection(V()), dir = this.info.play.dir; this.yaw = was === 'above' ? (dir * Math.PI) / 2 : Math.atan2(d.x, d.z); this.pitch = was === 'above' ? -0.6 : clamp(Math.asin(clamp(d.y, -1, 1)), -1.2, 0.6);
      if (was === 'above') this.cam.position.set(this.cam.position.x - dir * 14, 12, 0); this.dirty = true; this.move = null; this.roam();
    }
    if (mode === 'free' && (first || !same)) this.resetFree();
    if (!same && !first && !this.calm) this.move = { from, to: mode === 'free' || mode === 'roam' ? stand() : undefined, t0: performance.now() };
    this.freeSet = true; this.dirty = true;
  }
  /** Free roam: walk or fly with the keys, look around with the mouse. */
  key(code: string, down: boolean) { if (down) { this.held.add(code); this.wake(); } else this.held.delete(code); }
  letGo() { this.held.clear(); }
  private roam() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.clock) / 1000); this.clock = now; if (this.mode !== 'roam' || this.move) return;
    const on = (...k: string[]) => Number(k.some((q) => this.held.has(q))), ahead = on('KeyW') - on('KeyS'), side = on('KeyD') - on('KeyA'), up = on('KeyE') - on('KeyQ');
    if (ahead || side || up) { const v = (on('ShiftLeft', 'ShiftRight') ? 26 : 11) * dt, s = Math.sin(this.yaw), c = Math.cos(this.yaw), p = this.cam.position; p.x += (s * ahead - c * side) * v; p.z += (c * ahead + s * side) * v; p.y += up * v * 0.7; this.dirty = true; }
    if (this.dirty) { const p = this.cam.position, L = this.field.length; p.set(clamp(p.x, -45, L + 45), clamp(p.y, 0.6, 45), clamp(p.z, -60, 60)); this.cam.up.set(0, 1, 0); const k = Math.cos(this.pitch); this.cam.lookAt(p.x + Math.sin(this.yaw) * k, p.y + Math.sin(this.pitch), p.z + Math.cos(this.yaw) * k); this.cam.fov = this.fov(52); this.cam.updateProjectionMatrix(); }
  }
  /** The camera's place, to put it back on the next play. Nothing when it stands where the app put it, or moves by itself. */
  spot3(): Spot3 | null {
    const { mode } = this; if (!this.info || (mode !== 'roam' && !(mode === 'free' && this.turned))) return null; const p = this.cam.position, o = this.orbit.target, { dir } = this.info.play, los = this.los();
    return { mode, ahead: (p.x - los) * dir, up: p.y, z: p.z, look: { ahead: (o.x - los) * dir, up: o.y, z: o.z }, yaw: this.yaw * dir, pitch: this.pitch };
  }
  putBack(k: Spot3) {
    if (k.mode !== this.mode) return; const { dir } = this.info.play, los = this.los(); this.move = null; this.cam.position.set(los + k.ahead * dir, k.up, k.z);
    if (k.mode === 'free') { this.turned = true; this.orbit.target.set(los + k.look.ahead * dir, k.look.up, k.look.z); this.orbit.update(); } else { this.yaw = k.yaw * dir; this.pitch = k.pitch; }
    this.dirty = true; this.roam();
  }
  private los() { return this.info.los ?? this.field.length / 2; }
  resetFree() {
    this.turned = false;
    const los = this.info.los ?? this.field.length / 2, dir = this.info.play.dir, far = this.W / this.H < 1.1 ? 1.35 : 1;
    this.cam.up.set(0, 1, 0); this.cam.position.set(los - dir * 9 * far, 8.5 * far, 17 * far); this.orbit.target.set(los + dir * 5.5, 0.4, -0.5); this.cam.fov = this.fov(42); this.cam.updateProjectionMatrix(); this.orbit.update(); this.dirty = true;
    // A quarterback who stands deep would be outside the picture, ball and all: step back until they are in it.
    const qb = this.actors.find((a) => a.p.id === this.info.play.passerId), s = qb && at(qb.p.path, (this.info.play.moments.snap ?? this.info.play.start) + 0.6, 1.2); if (!s) return;
    for (let i = 0; i < 24; i++) { this.cam.updateMatrixWorld(); const q = this.at(s.x, s.y, 1).project(this.cam); if (Math.abs(q.x) < 0.86 && Math.abs(q.y) < 0.8 && q.z < 1) break; const o = this.orbit.target; o.x -= dir * 0.3; this.cam.position.x -= dir * 0.3; this.cam.position.sub(o).multiplyScalar(1.02).add(o); this.orbit.update(); }
  }

  /** Keeps enough width in view on a tall phone screen. */
  private fov(base: number) { const a = this.W / this.H, need = 2 * Math.atan(Math.tan((base * Math.PI) / 360) * 1.25); return a >= 1.25 ? base : Math.min(82, ((2 * Math.atan(Math.tan(need / 2) / a)) * 180) / Math.PI); }

  private view(t: number): View {
    const { info, field: f } = this, p = info.play, dir = p.dir, los = info.los ?? f.length / 2, up = new T.Vector3(0, 1, 0), g = this.rail(t), c = this.at(g.x, g.y);
    const smooth = (id: string | undefined, span: number) => { const q = this.actors.find((k) => k.p.id === id); if (!q) return null; const s = new T.Vector3(); let n = 0; for (let i = -4; i <= 4; i++) { const a = at(q.shown, t + (i * span) / 4, 9); if (a) { s.add(this.spot(a)); n++; } } return n ? s.divideScalar(n) : null; };
    if (this.mode === 'above') {
      const xs = info.players.flatMap((q) => between(q.path, p.moments.snap ?? p.start, p.moments.pull ?? p.end).map((s) => s.x)), a = Math.min(los - 7, ...xs), b = Math.max(los + 7, ...xs), fov = 34, tan = Math.tan((fov * Math.PI) / 360);
      // On a wide screen the field lies along the screen, seen from the near sideline like the 2D board.
      if (this.W / this.H > 1.25) { const h = Math.max((f.width + 3) / 2 / tan, (b - a + 5) / 2 / tan / (this.W / this.H)), look = new T.Vector3((a + b) / 2, 0, 0); return { pos: look.clone().setY(h), look, up: new T.Vector3(0, 0, -1), fov }; }
      const h = Math.max((b - a + 4) / 2 / tan, (f.width + 3) / 2 / tan / (this.W / this.H)); const look = new T.Vector3((a + b) / 2, 0, 0); return { pos: look.clone().setY(h), look, up: new T.Vector3(dir, 0, 0), fov };
    }
    if (this.mode === 'side') {
      // Keeps every player in the picture, leaning towards the ball.
      const mid = (g.lo + g.hi) / 2, half = (g.hi - g.lo) / 2, x = mid + 2 * Math.tanh(((c.x - mid) * 0.25) / 2), fov = (2 * Math.atan((half + 3.5) / 17 / (this.W / this.H)) * 180) / Math.PI;
      return { pos: new T.Vector3(x * 0.9 + (los + dir * 5) * 0.1, 8, f.width / 2 + 12), look: new T.Vector3(x, 0.8, c.z * 0.35), up, fov: clamp(fov, 33, 62) };
    }
    if (this.mode === 'defence') return { pos: new T.Vector3(Math.max(los * dir + 25, c.x * dir + 19) * dir, 8.5, c.z * 0.25), look: new T.Vector3(c.x * 0.5 + los * 0.5, 0.6, c.z * 0.5), up, fov: this.fov(42) };
    const sel = info.players.find((q) => q.id === this.follow);
    if (this.mode === 'follow' && sel) { const s = smooth(sel.id, 0.4) ?? c, d = sel.side === p.offense ? dir : -dir; return { pos: new T.Vector3(s.x - d * 5.2, 3, s.z + 1.1), look: new T.Vector3(s.x + d * 5, 0.9, s.z * 0.9), up, fov: this.fov(50) }; }
    if (this.mode === 'eyes' && sel) {
      const s = smooth(sel.id, 0.06) ?? c, look = new T.Vector3(); let n = 0; const ahead = (sel.side === p.offense ? dir : -dir) * 12;
      for (let i = -4; i <= 4; i++) { const b = ballAt(info, clamp(t + i * 0.07, p.start, p.end), f), q = b && this.spot(b, Math.max(0.9, b.z)); look.add(q && b!.by !== sel.id && q.distanceTo(s) > 2 ? q.sub(s).setLength(10).add(s) : new T.Vector3(s.x + ahead, 1, s.z * 0.8)); n++; }
      return { pos: s.setY(1.86), look: look.divideScalar(n), up, fov: this.fov(72) };
    }
    const q = smooth(p.passerId, 0.5) ?? new T.Vector3(los - dir * 6, 0, 0); return { pos: new T.Vector3(q.x - dir * 6, 3.7, q.z * 0.9), look: new T.Vector3(dir * Math.max((los + dir * 12) * dir, q.x * dir + 10), 0.2, q.z * 0.35 + c.z * 0.25), up, fov: this.fov(46) };
  }

  private poseAll(t: number) {
    const { info } = this, p = info.play, m = this.marks(), f = this.field, snap = m.snap ?? p.start, start = course(info, f), ball = ballAt(info, t, f), land = m.catch ?? (m.throw !== undefined ? m.throw + 0.9 : undefined);
    const ballPos = ball && this.spot(ball, ball.z);
    if (ballPos && ball!.k !== undefined && this.flight) ballPos.addScaledVector(this.flight.a, 1 - ball!.k!);
    const catcher = p.result === 'interception' && land !== undefined ? nearestOpponent(info, p.targetId, land) : p.targetId;
    const pulled = m.pull !== undefined && t >= m.pull, pull = this.duels.find((d) => d.kind === 'pull'), runner = pull?.on, scored = this.scored(); let grabbed: T.Vector3 | null = null;
    const center = start?.centre && this.actors.find((a) => a.p.id === start.centre);
    let held: T.Vector3 | null = null, aim: T.Vector3 | null = null;
    for (const [n, a] of this.actors.entries()) {
      const s0 = at(a.shown, t, 60), s = s0 && { ...s0 }, g = stepAt(a.steps, t); if (!s || !g) { a.fig.root.visible = false; continue; }
      const put = this.board?.get(id0(a)), dragged = this.drag?.a === a;
      if (put) { s.x = put.x; s.y = put.y; g.heading = put.heading; g.speed = dragged ? 4 : 0; g.forward = 1; g.lean = 0; if (dragged) g.phase = (this.drag!.dist / cycleLength(4)) * 2 * Math.PI; }
      else { const o = this.aside(n, t); s.x += o.x; s.y += o.y; }
      const offence = a.p.side === p.offense, root = a.fig.root, id = a.p.id;
      root.visible = true; root.position.copy(this.spot(s)); root.rotation.y = Math.atan2(Math.cos(g.heading), -Math.sin(g.heading));
      const away = clamp((t - snap) / 0.3), v = g.speed, fwd = V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), side = V(-fwd.z, 0, fwd.x), here = root.position;
      const spot = (ahead: number, right: number, h: number) => here.clone().addScaledVector(fwd, ahead).addScaledVector(side, right).setY(h);
      let look = 0;
      if (ballPos && ball!.by !== id && t > snap) look = Math.atan2(ballPos.x - here.x, ballPos.z - here.z) - root.rotation.y;
      look = Math.atan2(Math.sin(look), Math.cos(look)); if (Math.abs(look) > 2.3) look = 0;
      const ready = offence ? (a === center || id === p.passerId ? 0.25 : 0.55) : 0.75;
      const pose: Pose = { speed: v, phase: g.phase, forward: g.forward, lean: g.lean, crouch: mix(ready, offence ? (id === p.passerId ? 0.2 : 0.15) : 0.5, away) * (pulled ? 0.3 : 1), over: a === center ? 1 - away : 0, look };
      if (a === center && t < snap + 0.12) { const b = this.spot(start!.spot, 0.16); pose.right = { at: b, w: 1 }; pose.left = { at: b.clone().add(V(0, 0.02, 0)), w: 0.5 }; }
      const has = ball?.by === id;
      if (id === p.passerId && m.throw !== undefined && p.result !== 'run') {
        const chest = spot(0.3, 0.12, 1.42), wait = clamp((t - snap - 0.05) / 0.25) * (1 - clamp((t - m.throw) / 0.35));
        // Wind up over the shoulder, release out in front, follow through across the body.
        const up = clamp((t - (m.throw - 0.42)) / 0.26), go = clamp((t - (m.throw - 0.16)) / 0.16), after = clamp((t - m.throw) / 0.32), off = 1 - clamp((t - m.throw - 0.3) / 0.35);
        const hand = chest.clone().lerp(spot(-0.22, 0.36, 1.98), ease(up)).lerp(spot(0.38, 0.2, 2.2), ease(go)).lerp(spot(0.42, -0.22, 1.05), ease(after));
        pose.right = { at: hand, w: t < m.throw ? wait : off }; pose.left = { at: chest.clone().addScaledVector(side, -0.16).lerp(spot(0.55, -0.3, 1.5), ease(up) * (1 - ease(go))), w: t < m.throw ? wait : off * 0.4 };
        pose.twist = -0.55 * ease(up) + 1.0 * ease(go) - 0.45 * ease(after); pose.bend = 0.16 * ease(go) * off; if (t < m.throw) pose.crouch *= 1 - up;
      } else if (has && t < (m.throw ?? Infinity)) { const h = spot(0.24, 0.2, 1.2); pose.right = { at: h, w: 1 }; }
      if (id === catcher && land !== undefined && m.throw !== undefined && (m.catch !== undefined || p.result === 'interception' || p.result === 'incomplete')) {
        pose.hop = 0.2 * bump(t, land - 0.26, land, land + 0.24);
        const w = bump(t, land - 0.5, land - 0.08, land + 0.35), b = ballAt(info, land - 1e-3, f);
        if (w > 0 && b && ballPos) { const to = t < land ? this.spot(b, b.z).lerp(ballPos, 0.35) : spot(0.3, 0, 1.35); pose.right = { at: to.clone().addScaledVector(side, 0.09), w }; pose.left = { at: to.clone().addScaledVector(side, -0.09), w }; }
        if (has && t > land) { const k = clamp((t - land) / 0.35), h = spot(0.3, 0, 1.35).lerp(spot(0.17, 0.27, 1.2), k); pose.right = { at: h, w: 1 }; if (k < 1) pose.left = { at: h.clone().addScaledVector(side, -0.14), w: 1 - k }; }
      }
      if (land !== undefined && p.result === 'incomplete' && v < 3.5) {
        // Both hands to the head for a pass that was not caught.
        const w = bump(t, land + 0.35, land + 0.75, land + 1.9); if (id === catcher && w > 0) { pose.right = { at: spot(0.06, 0.15, 1.88), w }; pose.left = { at: spot(0.06, -0.15, 1.88), w }; pose.bend = -0.12 * w; }
      }
      // A defender close to the passer goes up with a hand to get in the way of the throw.
      const qb = !offence && m.throw !== undefined && t > snap + 0.6 && t < m.throw + 0.35 ? this.actors.find((q) => q.p.id === p.passerId) : undefined, qs = qb && at(qb.shown, t, 9);
      if (qs) { const w = clamp((3.4 - Math.hypot(qs.x - s.x, qs.y - s.y)) / 1.4) * bump(t, m.throw! - 0.5, m.throw! - 0.05, m.throw! + 0.35); if (w > 0) { pose.right = { at: spot(0.35, 0.16, 2.45), w }; pose.hop = 0.18 * w; } }
      for (const d of this.duels) {
        const other = d.by === id ? d.on : d.on === id ? d.by : null; if (!other || t < d.t - 0.6 || t > d.t + 2.6) continue;
        const k = this.actors.findIndex((q) => q.p.id === other), e = at(this.actors[k].shown, d.kind === 'pull' ? Math.min(t, d.t) : t, 1), o = this.aside(k, t); if (!e) continue;
        const them = this.at(e.x + o.x, e.y + o.y), to = them.clone().sub(here), right = Math.sign(to.dot(side)) || 1;
        if (d.by === id) {
          // A long low step and both hands at the hip. One comes away with the flag, or both close on air and the defender stumbles on.
          const go = bump(t, d.t - 0.5, d.t - 0.04, d.t + (d.kind === 'pull' ? 0.35 : 0.55)), hip = them.clone().setY(0.98).addScaledVector(to.setY(0).normalize(), -0.17);
          pose.lunge = go * 0.8; pose.bend = 0.6 * go; pose.crouch = Math.max(pose.crouch, 0.5 * go);
          if (d.kind === 'past') {
            const miss = clamp((t - d.t) / 0.3), trip = bump(t, d.t + 0.1, d.t + 0.5, d.t + 1.2), air = spot(0.75, 0.25, 0.75);
            pose.right = { at: hip.clone().lerp(air, ease(miss)), w: go }; pose.left = { at: hip.clone().lerp(spot(0.7, -0.2, 0.85), ease(miss)), w: go * 0.7 }; pose.bend = Math.max(0.6 * go, 0.5 * trip); pose.sway = -right * 0.16 * trip;
          } else {
            const up = clamp((t - d.t - 0.08) / 0.45), down = clamp((t - d.t - 1.35) / 0.35), show = clamp((t - d.t + 0.4) / 0.32) * (1 - down);
            pose.right = { at: hip.lerp(spot(0.22, 0.4, 2.2), ease(up)), w: show }; if (t < d.t) pose.left = { at: them.clone().setY(1.0), w: go * 0.5 };
          }
        } else {
          // The runner takes the hips away from the hand. After the flag is gone, they pull up and look round for it.
          const dodge = bump(t, d.t - 0.4, d.t - 0.02, d.t + 0.4); pose.sway = (pose.sway ?? 0) + right * (d.kind === 'past' ? 0.34 : 0.16) * dodge; pose.twist = (pose.twist ?? 0) + right * (d.kind === 'past' ? 0.5 : 0.25) * dodge; if (d.kind === 'past') { pose.hop = 0.12 * dodge; pose.crouch = Math.max(pose.crouch, 0.35 * dodge); }
          if (d.kind === 'pull') { const w = bump(t, d.t + 0.15, d.t + 0.6, d.t + 1.6); pose.look = mix(pose.look, -right * 1.1, w); pose.bend = 0.12 * w; pose.left = { at: spot(0.12, right * 0.3 || 0.3, 0.98), w: w * 0.7 }; }
        }
      }
      if (scored !== null && id === this.runner() && t > scored + 0.25) { const w = clamp((t - scored - 0.25) / 0.35); pose.left = { at: spot(0.1, -0.42, 2.35), w }; pose.right = { at: spot(0.1, 0.42, 2.35), w }; pose.hop = 0.22 * w * Math.abs(Math.sin((t - scored) * 6)) * (v < 3 ? 1 : 0.3); }
      a.fig.pose(pose); if (pull && id === pull.by) grabbed = a.fig.hand(1);
      a.fig.flags.forEach((q, k) => { q.visible = !(pulled && id === runner && k === (pull!.side > 0 ? 0 : 1)); });
      if (has) { held = a.fig.hand(1).addScaledVector(fwd, 0.05); aim = id === p.passerId && m.throw !== undefined ? fwd.clone().setY(0.25) : fwd.clone().setY(0.7); }
    }
    this.placeBall(ball, held ?? ballPos, aim, t);
    this.prize(pulled ? grabbed : null);
  }

  /** The pulled flag: held up in the defender's hand, then dropped, and left lying where the play is over. */
  private prize(hand: T.Vector3 | null) {
    const pull = this.info.play.moments.pull; let f = this.group.getObjectByName('prize') as T.Mesh | undefined; if (!hand || pull === undefined) { if (f) f.visible = false; return; }
    if (!f) { f = new T.Mesh(new T.PlaneGeometry(0.1, 0.5, 1, 6).translate(0, -0.25, 0), new T.MeshStandardMaterial({ color: 0xffd21a, side: T.DoubleSide, roughness: 0.6, emissive: 0x6b5200 })); f.name = 'prize'; f.castShadow = true; this.group.add(f); }
    const s = this.t - pull, drop = clamp((s - 1.35) / 0.5); f.visible = true; f.position.copy(hand); if (drop > 0) f.position.y = mix(hand.y, 0.05, drop * drop);
    f.rotation.set((drop * Math.PI) / 2, Math.atan2(this.cam.position.x - f.position.x, this.cam.position.z - f.position.z) * (1 - drop), 0.35 * Math.sin(s * 11) * Math.exp(-s * 1.2)); f.scale.setScalar(1.25);
  }

  private placeBall(ball: Ball | null, pos: T.Vector3 | null, aim: T.Vector3 | null, t: number) {
    this.ball.visible = !!ball && !!pos; if (!ball || !pos) return;
    this.ball.position.copy(pos); let d = aim;
    if (!d) { const n = ballAt(this.info, t + 0.04, this.field), q = n && this.spot(n, n.z); d = q && ball.k !== undefined && n!.k !== undefined ? q.sub(this.spot(ball, ball.z)) : V(this.info.play.dir, 0, 0); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); }
    this.ball.lookAt(pos.clone().add(d)); if (ball.k !== undefined) this.ball.rotateZ(t * 34);
    const far = this.cam.position.distanceTo(pos); this.ball.scale.setScalar(clamp(far / 16, 1, 1.7) * (ball.by ? 0.95 : 1.1)); // slightly larger from afar, so it can be followed
  }

  /** On a slow graphics chip a very sharp screen is drawn at normal sharpness, so the play keeps moving smoothly. */
  private slow = 0; private drawn = 0;
  private keepUp() {
    const now = performance.now(), gap = now - this.drawn; this.drawn = now; if (gap > 250 || this.gl.getPixelRatio() <= 1) return;
    this.slow = gap > 30 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow > 24) { this.slow = 0; this.sharp = Math.max(1, this.gl.getPixelRatio() - 0.5); this.gl.setPixelRatio(sharpness(this.W, this.H, Math.min(this.sharp, devicePixelRatio))); }
  }

  private draw() {
    if (!this.info || !this.W) return; this.keepUp();
    this.dirty = false; const { t, cam, info } = this, p = info.play;
    if ((this.mode !== 'free' && this.mode !== 'roam') || this.move) {
      const v = this.mode === 'free' || this.mode === 'roam' ? null : this.view(t);
      if (v) { cam.up.copy(v.up); cam.position.copy(v.pos); cam.lookAt(v.look); cam.fov = v.fov; }
      if (this.move) {
        const k = clamp((performance.now() - this.move.t0) / 850), e = ease(k), { from } = this.move;
        if (!v) cam.up.set(0, 1, 0); glide(cam, from, (!v && this.move.to) || { pos: cam.position, q: cam.quaternion, fov: cam.fov }, e);
        if (k >= 1) { this.move = null; this.dirty = true; }
      }
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.poseAll(t);
    const space = this.space ? spaceAt(info, t, this.board ?? undefined) : [], near = new Set(space.map((q) => q.near));
    this.gaps.forEach((g, i) => {
      const q = space[i]; g.line.visible = !!q; if (!q) return;
      const where = (id: string) => this.actors.find((k) => k.p.id === id)!.fig.root.position.clone().setY(0.05), a = where(q.id), b = where(q.near), d = b.clone().sub(a);
      g.line.position.copy(a).addScaledVector(d, 0.5); g.line.scale.x = Math.max(0.01, d.length()); g.line.rotation.y = Math.atan2(-d.z, d.x);
      g.mat.color.set(q.yards >= 4 ? 0x7fe39a : q.yards < 2 ? 0xff6b4a : 0xffd84d);
    });
    for (const a of this.actors) {
      const me = a.p.id === this.follow, offence = a.p.side === p.offense, eyes = this.mode === 'eyes' && me;
      if (eyes) a.fig.root.visible = false;
      const at = a.fig.root.position, big = me ? 1.22 : 1; a.foot.visible = a.fig.root.visible; a.ring.visible = a.fig.root.visible; a.beam.visible = me && !eyes && this.mode !== 'follow' && this.mode !== 'above';
      a.foot.position.set(at.x, 0.018, at.z); a.ring.position.set(at.x, 0.03, at.z); a.beam.position.copy(at); a.ring.scale.set(big, big, 1); a.ring.material.color.set(me ? 0xffd21a : RING[a.p.side]); const lost = isUnseen(a.p, t) && !this.board?.has(a.p.id); a.ring.material.map = lost ? groundMarks().dashed : groundMarks().ring; a.ring.material.opacity = me || lost ? 1 : 0.62;
      a.route.visible = !eyes && (this.routes === 'all' || (this.routes === 'offence' && offence && (a.p.id !== p.passerId || p.result === 'run')) || (me && this.routes !== 'none')); a.mat.uniforms.uT.value = Math.min(t, this.version?.from[a.p.id] ?? t);
      const dim = this.follow && !me && this.mode !== 'eyes' ? 0.55 : 1; a.mat.uniforms.uS.value = 0.95 * dim; a.mat.uniforms.uF.value = 0.42 * dim; (a.mat.uniforms.uC.value as T.Color).set(me ? 0xffd21a : ROUTE[a.p.side]);
      const yards = space.find((q) => q.id === a.p.id)?.yards, text = me ? a.name : a.number, key = `${text}|${yards?.toFixed(1) ?? ''}|${lost}`;
      if (key !== a.key) { a.key = key; const l = this.plate(text, a.p.side, yards, lost); a.plate.material.map = l.tex; a.plate.userData.ratio = l.ratio; }
      a.plate.visible = a.fig.root.visible; a.plate.material.opacity = near.size && !near.has(a.p.id) && !offence ? 0.45 : 1; a.plate.material.transparent = true;
      a.plate.position.copy(a.fig.root.position).setY(2.06);
    }
    this.mine.children.forEach((o) => { ((o as T.Mesh).material as T.ShaderMaterial).uniforms.uT.value = this.board ? 1e9 : t; });
    if (this.flight) { this.flight.mat.uniforms.uT.value = t; const m = this.marks(), land = m.catch ?? m.throw! + 0.9, on = t > m.throw! - 0.02 && t < land + (this.mode === 'follow' || this.mode === 'eyes' ? 0 : 0.8); this.flight.mesh.visible = on; const l = this.air.getObjectByName('landing'); if (l) l.visible = on && t < land; }
    for (const s of this.signs) {
      const k = (t - s.t) / s.long, who = this.mode === 'eyes' && s.id === this.follow ? s.other : s.id, a = who ? this.actors.find((q) => q.p.id === who) : undefined, on = k >= 0 && k < 1 && (a ? a.fig.root.visible : !s.id); s.label.visible = s.ring.visible = on; if (!on) continue;
      const w = a ? a.fig.root.position : this.spot(s.at!), fade = clamp((1 - k) * 4), go = clamp((t - s.t) / 0.7); s.label.position.set(w.x, a ? 2.1 : 0.5, w.z); s.label.material.opacity = fade;
      s.ring.position.set(w.x, 0.035, w.z); s.ring.scale.setScalar(1 + 1.6 * ease(go)); s.ring.material.opacity = 0.95 * (1 - go);
    }
    this.arrange();
    this.gl.render(this.scene, cam); this.onFrame?.(this.gl.domElement);
  }

  /** Keep labels one size on screen and lift the ones that would cover each other. */
  private arrange() {
    const { cam } = this, unit = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.H, tall = clamp(this.H * 0.052, 22, 32), done: { x: number; y: number; w: number }[] = [], v = V();
    const place = (s: T.Sprite, h: number) => {
      const w = h * s.userData.ratio; s.scale.set(w * unit, h * unit, 1); v.copy(s.position).project(cam); if (v.z > 1) { s.visible = false; return; }
      const x = (v.x * this.W) / 2; let y = (v.y * this.H) / 2, up = 0;
      for (let i = 0; i < 4; i++) { const hit = done.find((d) => Math.abs(d.x - x) < (d.w + w) / 2 && Math.abs(d.y - y) < h * 0.8); if (!hit) break; const d = hit.y + h * 0.82 - y; up += d; y += d; }
      s.center.y = (this.mode === 'above' ? 0.5 : 0) - up / h; done.push({ x, y, w });
    };
    this.actors.filter((a) => a.plate.visible).sort((a, b) => a.fig.root.position.distanceToSquared(cam.position) - b.fig.root.position.distanceToSquared(cam.position)).forEach((a) => place(a.plate, tall));
    this.signs.filter((q) => q.label.visible).forEach((q) => place(q.label, tall * 1.3 * (1 + 0.25 * bump(this.t, q.t - 0.05, q.t + 0.1, q.t + 0.3))));
  }

  /** The player nearest to a point on the screen, measured from feet to number plate. */
  private near(e: PointerEvent): Actor | undefined {
    const b = this.gl.domElement.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, px = (v: T.Vector3) => { v.project(this.cam); return { x: ((v.x + 1) / 2) * b.width, y: ((1 - v.y) / 2) * b.height, z: v.z }; };
    let best: Actor | undefined, d = e.pointerType === 'touch' ? 34 : 20;
    for (const a of this.actors) {
      if (!a.fig.root.visible) continue; const p = a.fig.root.position, foot = px(p.clone()), top = px(p.clone().setY(2.3)); if (foot.z > 1) continue;
      const dx = top.x - foot.x, dy = top.y - foot.y, k = clamp(((x - foot.x) * dx + (y - foot.y) * dy) / (dx * dx + dy * dy || 1)), wide = Math.min(30, Math.hypot(dx, dy) * 0.22), q = Math.max(0, Math.hypot(x - foot.x - dx * k, y - foot.y - dy * k) - wide);
      if (q < d) { d = q; best = a; }
    }
    return best;
  }
  /** Where a screen point meets a level plane at waist height. */
  private ground(e: PointerEvent): T.Vector3 | null {
    const b = this.gl.domElement.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam);
    const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -1), new T.Vector3()); return hit && hit.distanceTo(this.cam.position) < 140 ? hit : null;
  }

  private picking() {
    const el = this.gl.domElement; let press: { x: number; y: number; id: number; a?: Actor; look: boolean } | null = null;
    // Runs before the camera controls, so dragging a player does not turn the view.
    this.host.addEventListener('pointerdown', (e) => {
      if (e.target !== el || !this.info) return; if (press) { if (!this.drag) press = null; else e.stopPropagation(); return; }
      const a = e.button === 0 ? this.near(e) : undefined, grab = a && this.canDrag && !(this.mode === 'eyes' && a.p.id === this.follow);
      press = { x: e.clientX, y: e.clientY, id: e.pointerId, a, look: this.mode === 'roam' && !grab };
      if (grab || press.look) { e.stopPropagation(); el.setPointerCapture(e.pointerId); }
    }, true);
    el.addEventListener('pointermove', (e) => {
      if (!press) { if (e.pointerType === 'mouse') el.style.cursor = this.near(e) ? 'pointer' : ''; return; }
      if (e.pointerId !== press.id) return;
      if (press.look) { const k = 0.0042; this.yaw += (e.clientX - press.x) * k; this.pitch = clamp(this.pitch + (e.clientY - press.y) * k, -1.45, 1.2); if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 0) press.a = Math.hypot(e.movementX, e.movementY) > 3 ? undefined : press.a; press.x = e.clientX; press.y = e.clientY; this.dirty = true; return; }
      if (!press.a || !this.canDrag || !el.hasPointerCapture(e.pointerId)) return;
      if (!this.drag) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
        const g = this.ground(e); if (!g) return; const p = press.a.fig.root.position, from = { x: p.x, y: this.field.width / 2 - p.z }; this.drag = { a: press.a, pts: [], from, grip: g, dist: 0 }; el.style.cursor = 'grabbing'; this.onGrab?.();
      }
      const d = this.drag, g = this.ground(e); if (!g) return;
      const to = { x: clamp(d.from.x + g.x - d.grip.x, -1, this.field.length + 1), y: clamp(d.from.y - (g.z - d.grip.z), -1.5, this.field.width + 1.5) }, last = d.pts[d.pts.length - 1] ?? d.from, step = Math.hypot(to.x - last.x, to.y - last.y); if (step < 0.2) return;
      d.pts.push(to); d.dist += step; const back = d.pts[Math.max(0, d.pts.length - 5)] === to ? d.from : d.pts[Math.max(0, d.pts.length - 5)];
      this.board = new Map(this.board ?? []); this.board.set(d.a.p.id, { ...to, heading: Math.atan2(to.y - back.y, to.x - back.x) });
      if (d.live) { d.live.geometry.dispose(); (d.live.material as T.Material).dispose(); this.group.remove(d.live); }
      d.live = this.line([d.from, ...d.pts].map((q) => ({ ...q, t: 0 }))); (d.live.material as T.ShaderMaterial).uniforms.uT.value = 1; this.group.add(d.live); this.dirty = true;
    });
    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return; const { a, x, y } = press, d = this.drag; press = null; this.drag = null; el.style.cursor = '';
      if (d) { if (d.live) { d.live.geometry.dispose(); (d.live.material as T.Material).dispose(); this.group.remove(d.live); } this.dirty = true; if (d.pts.length) this.onMove?.(d.a.p.id, d.pts); }
      else if (a && e.type === 'pointerup' && Math.hypot(e.clientX - x, e.clientY - y) < 6) this.onPick?.(a.p.id);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { if (this.mode !== 'roam') return; e.preventDefault(); this.cam.position.addScaledVector(this.cam.getWorldDirection(V()), -e.deltaY * 0.012); this.dirty = true; }, { passive: false });
  }

  private resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.W = w; this.H = h; this.gl.setPixelRatio(sharpness(w, h, Math.min(this.sharp, devicePixelRatio))); this.gl.setSize(w, h, false); this.cam.aspect = w / h; if (this.mode === 'free') this.cam.fov = this.fov(42); this.cam.updateProjectionMatrix(); this.dirty = true; }
  private clear() {
    this.actors.forEach((a) => a.fig.dispose()); this.actors = []; this.gaps = []; this.signs = []; this.duels = []; this.flight = null; this.version = null; this.board = null; this.drag = null; this.empty(this.air); this.empty(this.mine);
    this.group.traverse((o) => { const m = o as T.Mesh; if (!m.geometry || m.geometry.getAttribute('color')) return; m.geometry.dispose(); const k = m.material as T.MeshBasicMaterial; k.map?.dispose?.(); k.dispose?.(); }); this.group.clear();
    this.plates.forEach((l) => l.tex.dispose()); this.plates.clear();
  }
  dispose() { this.gone = true; cancelAnimationFrame(this.raf); this.clear(); this.ro.disconnect(); this.sight?.disconnect(); this.orbit.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); this.gl.domElement.remove(); }
}
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const id0 = (a: Actor) => a.p.id;
