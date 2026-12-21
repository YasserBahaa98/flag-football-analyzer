import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlayInfo, PlayerInPlay } from '../core/analyze';
import { ballAt, nearestOpponent, spaceAt, type Ball } from '../core/ball';
import { gait, stepAt, type Step } from '../core/gait';
import { at, between } from '../core/motion';
import type { Field, Project, Pt } from '../core/types';
import { Figure, football, KITS, type Pose } from './figure';

export type CamMode = 'free' | 'side' | 'above' | 'qb' | 'defence' | 'follow' | 'eyes';
export type RouteMode = 'offence' | 'all' | 'none';
const ROUTE = { us: 0xffb08a, them: 0x9fc4ff }, PLATE = { us: '#b93c0b', them: '#1f54ad' };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const bump = (t: number, a: number, peak: number, b: number) => (t <= a || t >= b ? 0 : ease(t < peak ? (t - a) / (peak - a) : (b - t) / (b - peak)));

type Actor = { p: PlayerInPlay; fig: Figure; steps: Step[]; plate: T.Sprite; ring: T.Mesh; route: T.Group; mat: T.ShaderMaterial; number: string; name: string; key: string };
type View = { pos: T.Vector3; look: T.Vector3; up: T.Vector3; fov: number };

type Label = { tex: T.Texture; ratio: number };
/** A name plate. `side` adds a second, differently coloured part, used for yards of space. */
function label(text: string, bg: string, side?: { text: string; bg: string; ink: string }): Label {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '700 46px "Barlow Condensed", sans-serif'; g.font = font;
  const w1 = Math.max(74, Math.ceil(g.measureText(text).width) + 34), w2 = side ? Math.ceil(g.measureText(side.text).width) + 28 : 0, w = w1 + w2; c.width = w; c.height = 64;
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.beginPath(); g.roundRect(2, 2, w - 4, 60, 14); g.save(); g.clip();
  g.fillStyle = bg; g.fillRect(0, 0, w1, 64); if (side) { g.fillStyle = side.bg; g.fillRect(w1, 0, w2, 64); } g.restore();
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(); g.fillStyle = '#fff'; g.fillText(text, w1 / 2, 35); if (side) { g.fillStyle = side.ink; g.fillText(side.text, w1 + w2 / 2 - 2, 35); }
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; return { tex, ratio: w / 64 };
}
const sprite = (l: Label) => { const s = new T.Sprite(new T.SpriteMaterial({ map: l.tex, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false })); s.userData.ratio = l.ratio; s.center.set(0.5, 0); return s; };

/** A flat strip on the grass. The part already run is solid, the rest faint. */
function ribbon(pts: { v: T.Vector3; t: number }[], width: number, mat: T.Material, arrow = true) {
  const pos: number[] = [], time: number[] = [], idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)].v, b = pts[Math.min(pts.length - 1, i + 1)].v, d = b.clone().sub(a).setY(0).normalize(), nx = -d.z * width / 2, nz = d.x * width / 2;
    pos.push(p.v.x + nx, p.v.y, p.v.z + nz, p.v.x - nx, p.v.y, p.v.z - nz); time.push(p.t, p.t);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  if (arrow && pts.length > 3) {
    const e = pts[pts.length - 1], d = e.v.clone().sub(pts[pts.length - 4].v).setY(0).normalize(), w = width * 1.9, n = pos.length / 3;
    pos.push(e.v.x - d.z * w, e.v.y, e.v.z + d.x * w, e.v.x + d.z * w, e.v.y, e.v.z - d.x * w, e.v.x + d.x * w * 1.7, e.v.y, e.v.z + d.z * w * 1.7); time.push(e.t, e.t, e.t); idx.push(n, n + 1, n + 2);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(time, 1)); g.setIndex(idx);
  const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
}
const ribbonMat = (color: number, faint = 0.26, solid = 0.95) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: new T.Color(color) }, uF: { value: faint }, uS: { value: solid } },
  vertexShader: 'attribute float aT; varying float vT; void main(){ vT=aT; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float uT,uF,uS; uniform vec3 uC; varying float vT; void main(){ gl_FragColor=vec4(uC, vT<=uT ? uS : uF); if(gl_FragColor.a<.01) discard;\n#include <colorspace_fragment>\n}',
});

/** The field with world units in yards: x along the field, z toward the camera side, y up. */
export class Scene3D {
  private scene = new T.Scene(); private cam = new T.PerspectiveCamera(45, 16 / 9, 0.1, 600);
  private gl: T.WebGLRenderer; private orbit: OrbitControls; private actors: Actor[] = [];
  private ball = football(); private group = new T.Group(); private sun = new T.DirectionalLight(0xfff0d6, 3); private ro: ResizeObserver;
  private flight: { mesh: T.Mesh; mat: T.ShaderMaterial; a: T.Vector3; b: T.Vector3 } | null = null;
  private gaps: { line: T.Mesh; mat: T.MeshBasicMaterial }[] = []; private plates = new Map<string, Label>();
  private info!: PlayInfo; private t = 0; private raf = 0; private dirty = true; private gone = false; private W = 1; private H = 1;
  private move: { from: { pos: T.Vector3; q: T.Quaternion; fov: number }; t0: number } | null = null; private freeSet = false; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  mode: CamMode = 'free'; follow?: string; routes: RouteMode = 'offence'; space = false;
  /** Called after each new picture, used when saving a clip. */ onFrame?: (c: HTMLCanvasElement) => void;
  onPick?: (id: string) => void;

  constructor(private host: HTMLElement, private field: Field, private proj: Project) {
    this.gl = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio)); this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap;
    this.gl.toneMapping = T.NeutralToneMapping; this.gl.toneMappingExposure = 1.02;
    this.gl.domElement.setAttribute('role', 'img'); this.gl.domElement.setAttribute('aria-label', '3D replay of the play');
    host.prepend(this.gl.domElement);
    this.scene.fog = new T.Fog(0xcfe0e4, 70, 260);
    this.scene.add(new T.HemisphereLight(0xdfeeff, 0x5d7a4c, 1.7), this.sun, this.sun.target, this.group, this.ball);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.02; this.sun.shadow.radius = 3;
    this.surroundings(); this.ground();
    this.orbit = new OrbitControls(this.cam, this.gl.domElement);
    Object.assign(this.orbit, { maxPolarAngle: Math.PI / 2 - 0.04, minDistance: 3, maxDistance: 85, enableDamping: !this.calm, dampingFactor: 0.09 });
    this.orbit.addEventListener('change', () => { this.dirty = true; });
    this.picking();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    const loop = () => { if (this.gone) return; this.raf = requestAnimationFrame(loop); if (this.mode === 'free' && !this.move) this.orbit.update(); if (this.dirty || this.move) this.draw(); };
    this.raf = requestAnimationFrame(loop);
  }

  private at = (x: number, y: number, h = 0) => new T.Vector3(x, h, this.field.width / 2 - y);
  private spot = (p: Pt, h = 0) => this.at(p.x, p.y, h);

  private surroundings() {
    const L = this.field.length, sky = new T.SphereGeometry(300, 24, 12), top = new T.Color(0x5f9fcb), low = new T.Color(0xd9e8ea), c: number[] = [];
    for (let i = 0; i < sky.attributes.position.count; i++) { const q = low.clone().lerp(top, clamp(sky.attributes.position.getY(i) / 170) ** 0.7); c.push(q.r, q.g, q.b); }
    sky.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    const dome = new T.Mesh(sky, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, toneMapped: false })); dome.position.set(L / 2, 0, 0); this.scene.add(dome);
    // A quiet line of trees gives the eye something to judge distance by.
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 260, m = new T.Matrix4(), col = new T.Color();
    const crowns = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.04, r = 1 + rnd() * 0.3, s = 2.2 + rnd() * 2.4;
      m.makeScale(s * 1.15, s * (0.9 + rnd() * 0.6), s).setPosition(L / 2 + Math.cos(a) * (L / 2 + 78) * r, s * 0.6, Math.sin(a) * 104 * r);
      crowns.setMatrixAt(i, m); crowns.setColorAt(i, col.setHSL(0.26 + rnd() * 0.07, 0.2 + rnd() * 0.1, 0.24 + rnd() * 0.09));
    }
    this.scene.add(crowns);
  }

  private ground() {
    const f = this.field, k = Math.min(40, 4096 / (f.length + 14)), c = document.createElement('canvas'), M = 7; c.width = Math.floor((f.length + 2 * M) * k); c.height = Math.floor((f.width + 2 * M) * k);
    const g = c.getContext('2d')!, X = (x: number) => (x + M) * k, Y = (y: number) => (f.width - y + M) * k;
    g.fillStyle = '#547a45'; g.fillRect(0, 0, c.width, c.height);
    for (let x = 0; x < f.length; x += 5) { const w = Math.min(5, f.length - x); g.fillStyle = x < f.endzone || x >= f.length - f.endzone ? ((x / 5) % 2 ? '#2f5f49' : '#2b5843') : (x / 5) % 2 ? '#66904f' : '#5c8548'; g.fillRect(X(x), Y(f.width), w * k + 1, f.width * k); }
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26000; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,190,.05)' : 'rgba(0,30,0,.07)'; const s = 1 + rnd() * 5; g.fillRect(rnd() * c.width, rnd() * c.height, s, s * (0.5 + rnd())); }
    g.strokeStyle = 'rgba(255,255,255,.94)'; g.lineWidth = 0.12 * k; g.strokeRect(X(0), Y(f.width), f.length * k, f.width * k);
    const v = (x: number, a = 0, b = f.width) => { g.beginPath(); g.moveTo(X(x), Y(a)); g.lineTo(X(x), Y(b)); g.stroke(); };
    [f.endzone, f.length / 2, f.length - f.endzone].forEach((x) => v(x));
    g.setLineDash([0.6 * k, 0.6 * k]); g.lineWidth = 0.1 * k; [f.endzone + 5, f.length - f.endzone - 5].forEach((x) => v(x)); g.setLineDash([]);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
    const b = document.createElement('canvas'); b.width = b.height = 128; const bg = b.getContext('2d')!; for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const q = Math.floor(90 + rnd() * 165); bg.fillStyle = `rgb(${q},${q},${q})`; bg.fillRect(x, y, 1, 1); }
    const rough = new T.CanvasTexture(b); rough.wrapS = rough.wrapT = T.RepeatWrapping; rough.repeat.set((f.length + 2 * M) / 2.2, (f.width + 2 * M) / 2.2); rough.anisotropy = 8;
    const turf = new T.Mesh(new T.PlaneGeometry(f.length + 2 * M, f.width + 2 * M), new T.MeshStandardMaterial({ map: tex, bumpMap: rough, bumpScale: 1.6, roughness: 1 })); turf.rotation.x = -Math.PI / 2; turf.position.set(f.length / 2, 0, 0); turf.receiveShadow = true;
    const out = new T.Mesh(new T.CircleGeometry(290, 48), new T.MeshStandardMaterial({ color: 0x547a45, roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.set(f.length / 2, -0.04, 0);
    this.scene.add(turf, out);
    const cone = new T.CylinderGeometry(0.035, 0.17, 0.46, 16), foot = new T.BoxGeometry(0.42, 0.04, 0.42), mat = new T.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.6 });
    for (const x of [0, f.endzone, f.length / 2, f.length - f.endzone, f.length]) for (const y of [0, f.width]) { const m = new T.Mesh(cone, mat), n = new T.Mesh(foot, mat); m.position.copy(this.at(x, y, 0.25)); n.position.copy(this.at(x, y, 0.02)); m.castShadow = true; this.scene.add(m, n); }
  }

  /** Painted on the grass, readable from the camera's side of the field. */
  private paint(text: string, x: number, z: number, size: number, color: string) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d')!; g.font = '700 84px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 128, 52, 250);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(size * 2.67, size), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); this.group.add(m);
  }

  load(info: PlayInfo) {
    this.clear(); this.info = info;
    const { play, los } = info, dir = play.dir, f = this.field, half = f.width / 2, m = play.moments, snap = m.snap ?? play.start, end = m.pull ?? play.end;
    const strip = (x: number, color: number, w: number, o = 1) => { const l = new T.Mesh(new T.PlaneGeometry(w, f.width), new T.MeshBasicMaterial({ color, transparent: o < 1, opacity: o, depthWrite: false })); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.015, 0); this.group.add(l); };
    if (los !== null) {
      strip(los, 0xffd21a, 0.16);
      for (let d = 5; d <= 25; d += 5) { const x = los + dir * d; if (x < 0.5 || x > f.length - 0.5) break; for (const z of [half - 0.35, -half + 0.35]) { const tick = new T.Mesh(new T.PlaneGeometry(0.1, 0.7), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false })); tick.rotation.x = -Math.PI / 2; tick.position.set(x, 0.015, z); this.group.add(tick); } this.paint(String(d), x, half - 1.6, 1.25, 'rgba(255,255,255,.62)'); this.paint(String(d), x, -half + 1.6, 1.25, 'rgba(255,255,255,.62)'); }
      const gain = play.toGo ? los + dir * play.toGo : null, goal = dir > 0 ? f.length - f.endzone : f.endzone;
      if (gain !== null && Math.abs(gain - goal) > 0.6 && (goal - gain) * dir > 0) { strip(gain, 0xffffff, 0.22, 0.75); this.paint('1st down', gain, half + 1, 1.1, '#fff'); }
    }
    const watch = (p: PlayerInPlay) => (t: number, s: Pt): Pt | null => {
      const down = { x: s.x + dir * 15, y: s.y };
      if (p.side === play.offense) {
        if (t < snap) return down;
        if (p.id === play.passerId) { if (m.throw !== undefined && t > m.throw - 0.7 && t < m.throw + 0.6) { const g = info.players.find((q) => q.id === play.targetId), e = g && at(g.path, m.catch ?? m.throw + 0.9, 1); if (e) return e; } return down; }
      }
      const b = ballAt(info, t, f); return b && b.by !== p.id ? b : down;
    };
    this.actors = info.players.map((p) => {
      const who = this.proj.players.find((q) => q.id === p.id), number = who?.number || '?', fig = new Figure(KITS[p.side], number), offence = p.side === play.offense;
      // Defenders keep their eyes on the ball and backpedal until they have to run.
      const steps = gait(p.path, watch(p), (t) => (!offence && t < (m.throw ?? m.catch ?? snap + 1) ? [3.2, 5.6] : p.id === play.passerId ? [3.5, 5.5] : [0.8, 2.2]));
      const plate = sprite(this.plate(number, p.side)); plate.renderOrder = 10;
      const ring = new T.Mesh(new T.RingGeometry(0.55, 0.72, 40), new T.MeshBasicMaterial({ color: 0xffd21a, transparent: true, opacity: 0.95, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
      const mat = ribbonMat(ROUTE[p.side]), route = new T.Group(), pts: { v: T.Vector3; t: number }[] = [];
      for (const s of between(p.path, snap, end)) { const v = this.spot(s, 0.035); if (!pts.length || pts[pts.length - 1].v.distanceTo(v) > 0.22) pts.push({ v, t: s.t }); }
      if (pts.length > 4) route.add(ribbon(pts, offence ? 0.2 : 0.11, mat));
      this.group.add(fig.root, plate, ring, route);
      return { p, fig, steps, plate, ring, route, mat, number, name: who ? `${number === '?' ? '' : `${number} `}${who.name}` : 'Unnamed', key: '' };
    });
    for (const _ of this.actors) { const mat = new T.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), line = new T.Mesh(new T.PlaneGeometry(1, 0.13).rotateX(-Math.PI / 2), mat); line.visible = false; this.group.add(line); this.gaps.push({ line, mat }); }
    this.airPath(snap);
    const xs = info.players.flatMap((q) => between(q.path, snap, end).map((s) => s.x)), mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : f.length / 2;
    this.sun.target.position.set(mid, 0, 0); this.sun.position.set(mid - 16, 38, 22); const w = Math.max(24, xs.length ? (Math.max(...xs) - Math.min(...xs)) / 2 + 6 : 24);
    Object.assign(this.sun.shadow.camera, { left: -w, right: w, top: 24, bottom: -24, near: 5, far: 90 }); this.sun.shadow.camera.updateProjectionMatrix();
    this.freeSet = false; this.resize();
  }

  /** The curve of the pass, from the thrower's hand to the catcher's hands. */
  private airPath(snap: number) {
    const { info } = this, m = info.play.moments; if (m.throw === undefined || m.throw < snap) return;
    const land = m.catch ?? m.throw + 0.9, a = ballAt(info, m.throw + 1e-3, this.field), b = ballAt(info, land - 1e-3, this.field); if (!a || !b || a.k === undefined) return;
    this.poseAll(m.throw - 1e-3); const passer = this.actors.find((q) => q.p.id === info.play.passerId), start = passer ? passer.fig.hand(1) : this.spot(a, a.z);
    const stop = this.spot(b, b.z), A = start.clone().sub(this.spot(a, a.z)), pts: { v: T.Vector3; t: number }[] = [];
    this.flight = { a: A, b: new T.Vector3(), mesh: null!, mat: ribbonMat(0xffffff, 0.16, 0.7) };
    for (let i = 0; i <= 40; i++) { const t = m.throw + ((land - m.throw) * i) / 40, q = ballAt(info, Math.min(land - 1e-3, Math.max(m.throw + 1e-3, t)), this.field); if (q) pts.push({ v: this.spot(q, q.z).addScaledVector(A, 1 - (q.k ?? 1)), t }); }
    // Two crossed strips, so the curve can be seen from every side.
    const curve = new T.CatmullRomCurve3(pts.map((p) => p.v)), tube = new T.TubeGeometry(curve, 60, 0.035, 6), n = tube.attributes.position.count, time = new Float32Array(n);
    for (let i = 0; i < n; i++) time[i] = m.throw + (land - m.throw) * (Math.floor(i / 7) / 60);
    tube.setAttribute('aT', new T.BufferAttribute(time, 1)); this.flight.mesh = new T.Mesh(tube, this.flight.mat); this.group.add(this.flight.mesh);
    const spot = new T.Mesh(new T.RingGeometry(0.35, 0.45, 32), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })); spot.rotation.x = -Math.PI / 2; spot.position.set(stop.x, 0.025, stop.z); spot.name = 'landing'; this.group.add(spot);
  }

  private plate(text: string, side: 'us' | 'them', yards?: number): Label {
    const gap = yards === undefined ? '' : yards.toFixed(1), key = `${text}|${side}|${gap}`; let l = this.plates.get(key);
    if (!l) { const open = Number(gap) >= 4, tight = Number(gap) < 2; l = label(text, PLATE[side], gap ? { text: `${gap} yd`, bg: open ? '#dff5e4' : tight ? '#3a1410' : '#fff0b8', ink: open ? '#0f4a2c' : tight ? '#ffd5c8' : '#4a3600' } : undefined); this.plates.set(key, l); }
    return l;
  }

  setTime(t: number) { this.t = t; this.dirty = true; }
  set(o: { routes?: RouteMode; space?: boolean }) { Object.assign(this, o); this.dirty = true; }

  setMode(mode: CamMode, follow?: string) {
    const same = mode === this.mode && (follow === this.follow || !['follow', 'eyes'].includes(mode)), first = !this.freeSet;
    if (!same && !first && !this.calm) this.move = { from: { pos: this.cam.position.clone(), q: this.cam.quaternion.clone(), fov: this.cam.fov }, t0: performance.now() };
    this.mode = mode; this.follow = follow; this.orbit.enabled = mode === 'free';
    if (mode === 'free' && (first || !same)) this.resetFree();
    this.freeSet = true; this.dirty = true;
  }
  resetFree() {
    const los = this.info.los ?? this.field.length / 2, dir = this.info.play.dir, far = this.W / this.H < 1.1 ? 1.35 : 1;
    this.cam.up.set(0, 1, 0); this.cam.position.set(los - dir * 9 * far, 8.5 * far, 17 * far); this.orbit.target.set(los + dir * 5.5, 0.4, -0.5); this.cam.fov = this.fov(42); this.cam.updateProjectionMatrix(); this.orbit.update(); this.dirty = true;
  }

  /** Keeps enough width in view on a tall phone screen. */
  private fov(base: number) { const a = this.W / this.H, need = 2 * Math.atan(Math.tan((base * Math.PI) / 360) * 1.25); return a >= 1.25 ? base : Math.min(82, ((2 * Math.atan(Math.tan(need / 2) / a)) * 180) / Math.PI); }

  /** The middle of the action, averaged over a second so the camera never jerks. */
  private focus(t: number): T.Vector3 {
    const { info, field } = this, p = info.play, sum = new T.Vector3(); let n = 0;
    for (let i = -6; i <= 6; i++) { const b = ballAt(info, clamp(t + i * 0.1, p.start, p.end), field); if (b) { sum.add(this.at(b.x, b.y)); n++; } }
    return n ? sum.divideScalar(n) : this.at(info.los ?? field.length / 2, field.width / 2);
  }

  private view(t: number): View {
    const { info, field: f } = this, p = info.play, dir = p.dir, los = info.los ?? f.length / 2, up = new T.Vector3(0, 1, 0), c = this.focus(t);
    const smooth = (id: string | undefined, span: number) => { const q = info.players.find((k) => k.id === id); if (!q) return null; const s = new T.Vector3(); let n = 0; for (let i = -4; i <= 4; i++) { const a = at(q.path, t + (i * span) / 4, 9); if (a) { s.add(this.spot(a)); n++; } } return n ? s.divideScalar(n) : null; };
    if (this.mode === 'above') {
      const xs = info.players.flatMap((q) => between(q.path, p.moments.snap ?? p.start, p.moments.pull ?? p.end).map((s) => s.x)), a = Math.min(los - 7, ...xs), b = Math.max(los + 7, ...xs), fov = 34, tan = Math.tan((fov * Math.PI) / 360);
      const h = Math.max((b - a + 4) / 2 / tan, (f.width + 3) / 2 / tan / (this.W / this.H)); const look = new T.Vector3((a + b) / 2, 0, 0); return { pos: look.clone().setY(h), look, up: new T.Vector3(dir, 0, 0), fov };
    }
    if (this.mode === 'side') return { pos: new T.Vector3(c.x * 0.85 + (los + dir * 5) * 0.15, 8, f.width / 2 + 12), look: new T.Vector3(c.x, 0.8, c.z * 0.45), up, fov: this.fov(35) };
    if (this.mode === 'defence') return { pos: new T.Vector3(Math.max(los * dir + 25, c.x * dir + 19) * dir, 8.5, c.z * 0.25), look: new T.Vector3(c.x * 0.5 + los * 0.5, 0.6, c.z * 0.5), up, fov: this.fov(42) };
    const sel = info.players.find((q) => q.id === this.follow);
    if (this.mode === 'follow' && sel) { const s = smooth(sel.id, 0.4) ?? c, d = sel.side === p.offense ? dir : -dir; return { pos: new T.Vector3(s.x - d * 5.2, 3, s.z + 1.1), look: new T.Vector3(s.x + d * 5, 0.9, s.z * 0.9), up, fov: this.fov(50) }; }
    if (this.mode === 'eyes' && sel) {
      const s = smooth(sel.id, 0.06) ?? c, look = new T.Vector3(); let n = 0; const ahead = (sel.side === p.offense ? dir : -dir) * 12;
      for (let i = -4; i <= 4; i++) { const b = ballAt(info, clamp(t + i * 0.07, p.start, p.end), f), q = b && this.spot(b, Math.max(0.9, b.z)); look.add(q && b!.by !== sel.id && q.distanceTo(s) > 2 ? q.sub(s).setLength(10).add(s) : new T.Vector3(s.x + ahead, 1, s.z * 0.8)); n++; }
      return { pos: s.setY(1.86), look: look.divideScalar(n), up, fov: this.fov(72) };
    }
    const q = smooth(p.passerId, 0.5) ?? new T.Vector3(los - dir * 6, 0, 0); return { pos: new T.Vector3(q.x - dir * 6, 3.7, q.z * 0.9), look: new T.Vector3(los + dir * 12, 0.2, q.z * 0.35 + c.z * 0.25), up, fov: this.fov(46) };
  }

  private poseAll(t: number) {
    const { info } = this, p = info.play, m = p.moments, f = this.field, snap = m.snap ?? p.start, ball = ballAt(info, t, f), land = m.catch ?? (m.throw !== undefined ? m.throw + 0.9 : undefined);
    const ballPos = ball && this.spot(ball, ball.z);
    if (ballPos && ball!.k !== undefined && this.flight) ballPos.addScaledVector(this.flight.a, 1 - ball!.k!);
    const catcher = p.result === 'interception' && land !== undefined ? nearestOpponent(info, p.targetId, land) : p.targetId;
    const pulled = m.pull !== undefined && t >= m.pull, runner = p.result === 'interception' ? undefined : p.targetId ?? p.passerId;
    let center: Actor | undefined, best = 2.2;
    if (info.los !== null) for (const a of this.actors) { if (a.p.side !== p.offense || a.p.id === p.passerId) continue; const s = at(a.p.path, snap, 1), d = s ? Math.hypot(s.x - info.los, s.y - f.width / 2) : 9; if (d < best) { best = d; center = a; } }
    let held: T.Vector3 | null = null, aim: T.Vector3 | null = null;
    for (const a of this.actors) {
      const s = at(a.p.path, t, 60), g = stepAt(a.steps, t); if (!s || !g) { a.fig.root.visible = false; continue; }
      const seen = t >= a.p.path[0].t - 0.3 && t <= a.p.path[a.p.path.length - 1].t + 0.3, offence = a.p.side === p.offense, root = a.fig.root, id = a.p.id;
      root.visible = true; a.fig.fade(seen ? 1 : 0.32); root.position.copy(this.spot(s)); root.rotation.y = Math.atan2(Math.cos(g.heading), -Math.sin(g.heading));
      const away = clamp((t - snap) / 0.3), v = seen ? g.speed : 0, fwd = V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), side = V(-fwd.z, 0, fwd.x), here = root.position;
      const spot = (ahead: number, right: number, h: number) => here.clone().addScaledVector(fwd, ahead).addScaledVector(side, right).setY(h);
      let look = 0;
      if (ballPos && ball!.by !== id && t > snap) look = Math.atan2(ballPos.x - here.x, ballPos.z - here.z) - root.rotation.y;
      look = Math.atan2(Math.sin(look), Math.cos(look)); if (Math.abs(look) > 2.3) look = 0;
      const ready = offence ? (a === center || id === p.passerId ? 0.25 : 0.55) : 0.75;
      const pose: Pose = { speed: v, phase: g.phase, forward: g.forward, lean: g.lean, crouch: mix(ready, offence ? (id === p.passerId ? 0.2 : 0.15) : 0.5, away) * (pulled ? 0.3 : 1), over: a === center ? 1 - away : 0, look };
      if (a === center && t < snap + 0.12 && info.los !== null) { const b = this.at(info.los, f.width / 2, 0.16); pose.right = { at: b, w: 1 }; pose.left = { at: b.clone().add(V(0, 0.02, 0)), w: 0.5 }; }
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
        const w = bump(t, land - 0.5, land - 0.08, land + 0.35), b = ballAt(info, land - 1e-3, f);
        if (w > 0 && b && ballPos) { const to = t < land ? this.spot(b, b.z).lerp(ballPos, 0.35) : spot(0.3, 0, 1.35); pose.right = { at: to.clone().addScaledVector(side, 0.09), w }; pose.left = { at: to.clone().addScaledVector(side, -0.09), w }; }
        if (has && t > land) { const k = clamp((t - land) / 0.35), h = spot(0.3, 0, 1.35).lerp(spot(0.17, 0.27, 1.2), k); pose.right = { at: h, w: 1 }; if (k < 1) pose.left = { at: h.clone().addScaledVector(side, -0.14), w: 1 - k }; }
      }
      const victim = runner && this.actors.find((q) => q.p.id === runner);
      if (m.pull !== undefined && id === p.pullerId && victim) {
        const e = at(victim.p.path, Math.min(t, m.pull), 1), w = bump(t, m.pull - 0.45, m.pull, m.pull + 1.4);
        if (e && w > 0) { const reach = this.spot(e, 0.95), raise = clamp((t - m.pull) / 0.45); if (!pulled) pose.bend = 0.45 * w; const to = reach.lerp(spot(0.25, 0.42, 2.15), ease(raise)); pose.right = { at: to, w: Math.min(1, w * 1.4) }; }
      }
      a.fig.pose(pose);
      a.fig.flags[0].visible = !(pulled && id === runner && p.pullerId);
      if (has) { held = a.fig.hand(1).addScaledVector(fwd, 0.05); aim = id === p.passerId && m.throw !== undefined ? fwd.clone().setY(0.25) : fwd.clone().setY(0.7); }
    }
    this.placeBall(ball, held ?? ballPos, aim, t);
    this.prize(pulled && !!p.pullerId);
  }

  /** The pulled flag, shown in the defender's hand. */
  private prize(on: boolean) {
    const a = this.actors.find((q) => q.p.id === this.info.play.pullerId), m = this.info.play.moments; let f = this.group.getObjectByName('prize') as T.Mesh | undefined;
    if (!on || !a || this.t > m.pull! + 1.1) { if (f) f.visible = false; return; }
    if (!f) { f = new T.Mesh(new T.PlaneGeometry(0.08, 0.42).translate(0, -0.21, 0), new T.MeshStandardMaterial({ color: 0xffd21a, side: T.DoubleSide, roughness: 0.6 })); f.name = 'prize'; f.castShadow = true; this.group.add(f); }
    f.visible = true; f.position.copy(a.fig.hand(1)); f.rotation.set(0, Math.atan2(this.cam.position.x - f.position.x, this.cam.position.z - f.position.z), 0.25 * Math.sin(this.t * 9));
  }

  private placeBall(ball: Ball | null, pos: T.Vector3 | null, aim: T.Vector3 | null, t: number) {
    this.ball.visible = !!ball && !!pos; if (!ball || !pos) return;
    this.ball.position.copy(pos); let d = aim;
    if (!d) { const n = ballAt(this.info, t + 0.04, this.field), q = n && this.spot(n, n.z); d = q && ball.k !== undefined && n!.k !== undefined ? q.sub(this.spot(ball, ball.z)) : V(this.info.play.dir, 0, 0); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); }
    this.ball.lookAt(pos.clone().add(d)); if (ball.k !== undefined) this.ball.rotateZ(t * 34);
    const far = this.cam.position.distanceTo(pos); this.ball.scale.setScalar(clamp(far / 16, 1, 1.7) * (ball.by ? 0.95 : 1.1)); // slightly larger from afar, so it can be followed
  }

  private draw() {
    if (!this.info || !this.W) return;
    this.dirty = false; const { t, cam, info } = this, p = info.play;
    if (this.mode !== 'free' || this.move) {
      const v = this.mode === 'free' ? null : this.view(t);
      if (v) { cam.up.copy(v.up); cam.position.copy(v.pos); cam.lookAt(v.look); cam.fov = v.fov; }
      if (this.move) {
        const k = clamp((performance.now() - this.move.t0) / 850), e = ease(k), { from } = this.move;
        if (!v) { cam.up.set(0, 1, 0); this.freePose ??= { pos: cam.position.clone(), fov: cam.fov }; cam.position.copy(this.freePose.pos); cam.fov = this.freePose.fov; cam.lookAt(this.orbit.target); }
        cam.position.lerpVectors(from.pos, cam.position, e); cam.quaternion.slerpQuaternions(from.q, cam.quaternion, e); cam.fov = mix(from.fov, cam.fov, e);
        if (k >= 1) { this.move = null; this.freePose = undefined; this.dirty = true; }
      }
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.poseAll(t);
    const space = this.space ? spaceAt(info, t) : [], near = new Set(space.map((q) => q.near));
    this.gaps.forEach((g, i) => {
      const q = space[i]; g.line.visible = !!q; if (!q) return;
      const a = this.spot(at(info.players.find((k) => k.id === q.id)!.path, t)!, 0.05), b = this.spot(at(info.players.find((k) => k.id === q.near)!.path, t)!, 0.05), d = b.clone().sub(a);
      g.line.position.copy(a).addScaledVector(d, 0.5); g.line.scale.x = Math.max(0.01, d.length()); g.line.rotation.y = Math.atan2(-d.z, d.x);
      g.mat.color.set(q.yards >= 4 ? 0x7fe39a : q.yards < 2 ? 0xff6b4a : 0xffd84d);
    });
    for (const a of this.actors) {
      const me = a.p.id === this.follow, offence = a.p.side === p.offense, eyes = this.mode === 'eyes' && me;
      if (eyes) a.fig.root.visible = false;
      a.ring.visible = me && !eyes && this.mode !== 'follow'; a.ring.position.set(a.fig.root.position.x, 0.03, a.fig.root.position.z);
      a.route.visible = !eyes && (this.routes === 'all' || (this.routes === 'offence' && offence && (a.p.id !== p.passerId || p.result === 'run')) || (me && this.routes !== 'none')); a.mat.uniforms.uT.value = t;
      const dim = this.follow && !me && this.mode !== 'eyes' ? 0.55 : 1; a.mat.uniforms.uS.value = 0.95 * dim; a.mat.uniforms.uF.value = 0.26 * dim; (a.mat.uniforms.uC.value as T.Color).set(me ? 0xffd21a : ROUTE[a.p.side]);
      const yards = space.find((q) => q.id === a.p.id)?.yards, text = me ? a.name : a.number, key = `${text}|${yards?.toFixed(1) ?? ''}`;
      if (key !== a.key) { a.key = key; const l = this.plate(text, a.p.side, yards); a.plate.material.map = l.tex; a.plate.userData.ratio = l.ratio; }
      a.plate.visible = a.fig.root.visible; a.plate.material.opacity = near.size && !near.has(a.p.id) && !offence ? 0.45 : 1; a.plate.material.transparent = true;
      a.plate.position.copy(a.fig.root.position).setY(2.1);
    }
    if (this.flight) { this.flight.mat.uniforms.uT.value = t; const on = t > (p.moments.throw ?? 0) - 0.02 && t < (p.moments.catch ?? p.moments.throw! + 0.9) + (this.mode === 'follow' || this.mode === 'eyes' ? 0 : 0.8); this.flight.mesh.visible = on; const l = this.group.getObjectByName('landing'); if (l) l.visible = on && t < (p.moments.catch ?? p.moments.throw! + 0.9); }
    this.arrange();
    this.gl.render(this.scene, cam); this.onFrame?.(this.gl.domElement);
  }
  private freePose?: { pos: T.Vector3; fov: number };

  /** Keep labels one size on screen and lift the ones that would cover each other. */
  private arrange() {
    const { cam } = this, unit = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.H, tall = clamp(this.H * 0.045, 17, 26), done: { x: number; y: number; w: number }[] = [], v = V();
    const place = (s: T.Sprite, h: number) => {
      const w = h * s.userData.ratio; s.scale.set(w * unit, h * unit, 1); v.copy(s.position).project(cam); if (v.z > 1) { s.visible = false; return; }
      const x = (v.x * this.W) / 2; let y = (v.y * this.H) / 2, up = 0;
      for (let i = 0; i < 4; i++) { const hit = done.find((d) => Math.abs(d.x - x) < (d.w + w) / 2 && Math.abs(d.y - y) < h + 1); if (!hit) break; const d = hit.y + h + 2 - y; up += d; y += d; }
      s.center.y = (this.mode === 'above' ? 0.5 : 0) - up / h; done.push({ x, y, w });
    };
    this.actors.filter((a) => a.plate.visible).sort((a, b) => a.fig.root.position.distanceToSquared(cam.position) - b.fig.root.position.distanceToSquared(cam.position)).forEach((a) => place(a.plate, tall));
  }

  private picking() {
    const el = this.gl.domElement; let x = 0, y = 0; el.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; });
    el.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 6 || !this.info) return;
      const b = el.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam);
      const hit = ray.intersectObjects(this.actors.filter((a) => a.fig.root.visible).map((a) => a.fig.hit), false)[0], who = hit && this.actors.find((a) => a.fig.hit === hit.object); if (who) this.onPick?.(who.p.id);
    });
  }

  private resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.W = w; this.H = h; this.gl.setSize(w, h, false); this.cam.aspect = w / h; if (this.mode === 'free') this.cam.fov = this.fov(42); this.cam.updateProjectionMatrix(); this.dirty = true; }
  private clear() {
    this.actors.forEach((a) => a.fig.dispose()); this.actors = []; this.gaps = []; this.flight = null;
    this.group.traverse((o) => { const m = o as T.Mesh; if (!m.geometry || m.geometry.getAttribute('color')) return; m.geometry.dispose(); const k = m.material as T.MeshBasicMaterial; k.map?.dispose?.(); k.dispose?.(); }); this.group.clear();
    this.plates.forEach((l) => l.tex.dispose()); this.plates.clear();
  }
  dispose() { this.gone = true; cancelAnimationFrame(this.raf); this.clear(); this.ro.disconnect(); this.orbit.dispose(); this.gl.dispose(); this.gl.domElement.remove(); }
}
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
