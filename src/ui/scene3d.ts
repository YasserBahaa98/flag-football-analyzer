import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlayInfo } from '../core/analyze';
import { ballAt } from '../core/ball';
import { at, between } from '../core/motion';
import type { Field, Project } from '../core/types';

export type CamMode = 'free' | 'above' | 'qb' | 'eyes';
const SHIRT = { us: 0xd9480f, them: 0x2563c9 };
const SKIN = [0x8d5a3b, 0xc98f68, 0xe3b48f, 0x5e3b28];

type Figure = { id: string; root: T.Group; legs: T.Object3D[]; arms: T.Object3D[]; phase: number; ring: T.Mesh; head: T.Object3D; route: T.Line };

function plate(text: string, color: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.beginPath(); g.roundRect(4, 4, 120, 56, 14); g.fill();
  g.fillStyle = '#fff'; g.font = '700 42px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 34, 110);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false }));
  s.scale.set(0.064, 0.032, 1); s.position.y = 2.15; s.center.set(0.5, 0);
  return s;
}

/** The field with world units in yards: x along the field, z toward the camera side, y up. */
export class Scene3D {
  private scene = new T.Scene(); private cam = new T.PerspectiveCamera(48, 16 / 9, 0.1, 400);
  private gl: T.WebGLRenderer; private orbit: OrbitControls; private figures: Figure[] = [];
  private ball: T.Mesh; private group = new T.Group(); private lastT = 0; private ro: ResizeObserver;
  mode: CamMode = 'free'; follow?: string; showRoutes = true;
  private info!: PlayInfo;

  constructor(private host: HTMLElement, private field: Field, private proj: Project) {
    this.gl = new T.WebGLRenderer({ antialias: true });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio)); this.gl.shadowMap.enabled = true;
    host.prepend(this.gl.domElement);
    this.scene.background = new T.Color(0xb5d2de); this.scene.fog = new T.Fog(0xb5d2de, 70, 190);
    this.scene.add(new T.HemisphereLight(0xeaf6ff, 0x4a6b4d, 1.9));
    const sun = new T.DirectionalLight(0xfff2d8, 2.4), L = field.length;
    sun.position.set(L * 0.25, 40, 30); sun.target.position.set(L / 2, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -L * 0.6, right: L * 0.6, top: 32, bottom: -32, far: 120 }); sun.shadow.bias = -0.0008;
    this.scene.add(sun, sun.target, this.group);
    this.ground();
    this.ball = new T.Mesh(new T.SphereGeometry(0.16, 14, 10), new T.MeshStandardMaterial({ color: 0x7a3d1a, roughness: 0.6 }));
    this.ball.scale.set(1.7, 1, 1); this.ball.castShadow = true; this.scene.add(this.ball);
    this.orbit = new OrbitControls(this.cam, this.gl.domElement);
    this.orbit.maxPolarAngle = Math.PI / 2 - 0.03; this.orbit.minDistance = 4; this.orbit.maxDistance = 90;
    this.orbit.addEventListener('change', () => { if (this.mode === 'free') this.gl.render(this.scene, this.cam); });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
  }

  private at = (x: number, y: number, h = 0) => new T.Vector3(x, h, this.field.width / 2 - y);

  private ground() {
    const f = this.field, c = document.createElement('canvas'), k = 26; c.width = (f.length + 12) * k; c.height = (f.width + 12) * k;
    const g = c.getContext('2d')!, X = (x: number) => (x + 6) * k, Y = (y: number) => (f.width - y + 6) * k;
    g.fillStyle = '#3f7d4c'; g.fillRect(0, 0, c.width, c.height);
    for (let x = 0; x < f.length; x += 5) { g.fillStyle = x < f.endzone || x >= f.length - f.endzone ? '#1f5d49' : (x / 5) % 2 ? '#4c9159' : '#468952'; g.fillRect(X(x), Y(f.width), 5 * k, f.width * k); }
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(X(0), Y(f.width), f.length * k, f.width * k);
    const v = (x: number) => { g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(f.width)); g.stroke(); };
    [f.endzone, f.length / 2, f.length - f.endzone].forEach(v);
    g.setLineDash([14, 14]); g.lineWidth = 3; [f.endzone + 5, f.length - f.endzone - 5].forEach(v); g.setLineDash([]);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const turf = new T.Mesh(new T.PlaneGeometry(f.length + 12, f.width + 12), new T.MeshStandardMaterial({ map: tex, roughness: 1 }));
    turf.rotation.x = -Math.PI / 2; turf.position.set(f.length / 2, 0, 0); turf.receiveShadow = true;
    const out = new T.Mesh(new T.PlaneGeometry(500, 500), new T.MeshStandardMaterial({ color: 0x527f56, roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.y = -0.05;
    this.scene.add(turf, out);
    const cone = new T.ConeGeometry(0.2, 0.5, 12), mat = new T.MeshStandardMaterial({ color: 0xff7a1a });
    for (const x of [0, f.endzone, f.length / 2, f.length - f.endzone, f.length]) for (const y of [0, f.width]) { const m = new T.Mesh(cone, mat); m.position.copy(this.at(x, y, 0.25)); m.castShadow = true; this.scene.add(m); }
  }

  load(info: PlayInfo) {
    this.info = info;
    this.group.traverse((o) => { const m = o as T.Mesh; m.geometry?.dispose(); }); this.group.clear();
    if (info.los !== null) { const l = new T.Mesh(new T.PlaneGeometry(0.16, this.field.width), new T.MeshBasicMaterial({ color: 0xf2c500, polygonOffset: true, polygonOffsetFactor: -2 })); l.rotation.x = -Math.PI / 2; l.position.set(info.los, 0.02, 0); this.group.add(l); }
    this.figures = info.players.map((p, n) => {
      const who = this.proj.players.find((q) => q.id === p.id), root = new T.Group(), shirt = new T.MeshStandardMaterial({ color: SHIRT[p.side], roughness: 0.75 });
      const skin = new T.MeshStandardMaterial({ color: SKIN[n % 4], roughness: 0.8 }), short = new T.MeshStandardMaterial({ color: p.side === 'us' ? 0x23272f : 0xf0f0ec, roughness: 0.9 }), flag = new T.MeshStandardMaterial({ color: 0xf2c500, side: T.DoubleSide });
      const part = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z = 0, parent: T.Object3D = root) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
      part(new T.CapsuleGeometry(0.23, 0.42, 6, 12), shirt, 0, 1.25).scale.z = 0.72;
      part(new T.CapsuleGeometry(0.21, 0.1, 4, 10), short, 0, 0.92).scale.z = 0.75;
      const head = part(new T.SphereGeometry(0.15, 16, 12), skin, 0, 1.82);
      const limb = (x: number, y: number, len: number, r: number, m: T.Material, foot = false) => { const j = new T.Group(); j.position.set(x, y, 0); part(new T.CapsuleGeometry(r, len, 4, 8), m, 0, -len / 2 - r * 0.4, 0, j); if (foot) part(new T.BoxGeometry(0.13, 0.09, 0.3), new T.MeshStandardMaterial({ color: 0x1b1b1b }), 0, -len - r - 0.05, 0.06, j); root.add(j); return j; };
      const legs = [limb(-0.11, 0.86, 0.58, 0.085, skin, true), limb(0.11, 0.86, 0.58, 0.085, skin, true)], arms = [limb(-0.3, 1.5, 0.46, 0.06, skin), limb(0.3, 1.5, 0.46, 0.06, skin)];
      for (const x of [-0.25, 0.25]) part(new T.PlaneGeometry(0.09, 0.42), flag, x, 0.78, -0.05).rotation.y = Math.PI / 2;
      const color = p.side === 'us' ? '#b93c0b' : '#1f54ad'; root.add(plate(who?.number || '?', color));
      const ring = new T.Mesh(new T.RingGeometry(0.42, 0.56, 32), new T.MeshBasicMaterial({ color: 0xf2c500, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; root.add(ring);
      const snap = info.play.moments.snap ?? info.play.start, path = between(p.path, snap, info.play.moments.pull ?? info.play.end);
      const route = new T.Line(new T.BufferGeometry().setFromPoints(path.map((s) => this.at(s.x, s.y, 0.05))), new T.LineBasicMaterial({ color: p.side === 'us' ? 0xffd9c7 : 0xcfe0ff }));
      this.group.add(root, route);
      return { id: p.id, root, legs, arms, phase: n, ring, head, route };
    });
    this.resize();
  }

  /** Put the camera somewhere useful for the current mode. */
  setMode(mode: CamMode, follow?: string) {
    this.mode = mode; this.follow = follow; this.orbit.enabled = mode === 'free';
    const los = this.info.los ?? this.field.length / 2, dir = this.info.play.dir;
    if (mode === 'free') { this.cam.position.set(los - dir * 5, 11, 23); this.orbit.target.set(los + dir * 6, 0, 0.5); this.cam.up.set(0, 1, 0); this.orbit.update(); }
    this.render(this.lastT);
  }

  render(t: number) {
    if (!this.info) return;
    const dt = Math.max(-0.1, Math.min(0.1, t - this.lastT)); this.lastT = t;
    const ball = ballAt(this.info, t, this.field);
    for (const f of this.figures) {
      const s = at(this.info.players.find((p) => p.id === f.id)!.path, t, 0.4);
      f.root.visible = !!s; f.route.visible = this.showRoutes; f.ring.visible = f.id === this.follow && this.mode !== 'eyes';
      if (!s) continue;
      f.root.position.copy(this.at(s.x, s.y));
      if (s.speed > 0.8) f.root.rotation.y = Math.atan2(s.vx, -s.vy); else if (ball) f.root.rotation.y = Math.atan2(ball.x - s.x, -(ball.y - s.y));
      f.phase += dt * (3 + s.speed * 1.7);
      const w = Math.sin(f.phase) * Math.min(0.95, s.speed / 7);
      f.legs[0].rotation.x = w; f.legs[1].rotation.x = -w; f.arms[0].rotation.x = -w * 0.9; f.arms[1].rotation.x = w * 0.9;
      f.root.rotation.x = 0; f.head.visible = true; f.root.children.forEach((c) => { c.visible = c === f.ring ? f.ring.visible : !(this.mode === 'eyes' && f.id === this.follow); });
    }
    this.ball.visible = !!ball;
    if (ball) this.ball.position.copy(this.at(ball.x, ball.y, ball.z));
    this.aim(t, ball);
    this.gl.render(this.scene, this.cam);
  }

  private aim(t: number, ball: { x: number; y: number; z: number } | null) {
    const { info, cam } = this, los = info.los ?? this.field.length / 2, dir = info.play.dir, base = this.mode === 'above' ? 40 : this.mode === 'eyes' ? 78 : 50;
    if (cam.fov !== base) { cam.fov = base; cam.updateProjectionMatrix(); }
    cam.up.set(0, 1, 0);
    if (this.mode === 'above') { cam.up.set(dir, 0, 0); cam.position.set(los + dir * 7, 52, 0); cam.lookAt(los + dir * 7, 0, 0); }
    else if (this.mode === 'qb') {
      const q = info.players.find((p) => p.id === info.play.passerId), s = q && at(q.path, t, 9), x = s?.x ?? los - dir * 6, y = s?.y ?? this.field.width / 2;
      cam.position.copy(this.at(x - dir * 6.5, y, 4.4)); cam.lookAt(this.at(los + dir * 13, this.field.width / 2 + (y - this.field.width / 2) * 0.4, 0));
    } else if (this.mode === 'eyes') {
      const p = info.players.find((q) => q.id === this.follow), s = p && at(p.path, t, 9);
      if (!s) return;
      cam.position.copy(this.at(s.x, s.y, 1.85));
      const near = ball && Math.hypot(ball.x - s.x, ball.y - s.y) < 1.5, up = p!.side === info.play.offense ? dir : -dir;
      cam.lookAt(ball && !near ? this.at(ball.x, ball.y, Math.max(0.9, ball.z)) : this.at(s.x + up * 12, s.y, 0.8));
    }
  }

  private resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.render(this.lastT); }
  dispose() { this.ro.disconnect(); this.orbit.dispose(); this.gl.dispose(); this.gl.domElement.remove(); }
}
