// A jointed player for the 3D replay. Units are yards; the model faces +z.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const THIGH = 0.47, SHIN = 0.45, ANKLE = 0.08, UPPER = 0.31, FORE = 0.29;
export type Kit = { shirt: string; dark: string; shorts: string; socks: string };
export const KITS: Record<'us' | 'them', Kit> = {
  us: { shirt: '#e2500f', dark: '#a63406', shorts: '#23272f', socks: '#e2500f' },
  them: { shirt: '#2a69d4', dark: '#173f86', shorts: '#eef0ec', socks: '#2a69d4' },
};
// One neutral skin tone for everybody, because the app does not know what anyone looks like.
const SKIN = '#b57f5e', HAIR = '#2a211c', SHOE = '#17191c';

const tint = (g: T.BufferGeometry, color: string) => {
  const q = g.index ? g.toNonIndexed() : g, c = new T.Color(color), n = q.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  q.setAttribute('color', new T.BufferAttribute(a, 3));
  return q;
};
const join = (...p: T.BufferGeometry[]) => mergeGeometries(p)!;
/** A tapered limb hanging down from 0 to -len. */
const limb = (len: number, top: number, bottom: number, color: string, from = 0) => tint(new T.CylinderGeometry(top, bottom, len, 12, 1).translate(0, -from - len / 2, 0), color);
const ball = (r: number, color: string, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => tint(new T.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), color);

type Shapes = Record<'hips' | 'torso' | 'head' | 'upper' | 'fore' | 'thigh' | 'shin' | 'foot' | 'flag', T.BufferGeometry>;
const cache = new Map<Kit, Shapes>();
function shapes(k: Kit): Shapes {
  const hit = cache.get(k); if (hit) return hit;
  const profile = [[0.001, -0.02], [0.15, -0.02], [0.152, 0.04], [0.158, 0.16], [0.178, 0.32], [0.184, 0.42], [0.172, 0.5], [0.13, 0.55], [0.072, 0.58], [0.001, 0.585]].map(([x, y]) => new T.Vector2(x, y));
  const s: Shapes = {
    torso: new T.LatheGeometry(profile, 28).scale(1.22, 1, 0.82),
    hips: join(ball(0.165, k.shorts, 0, -0.02, 0, 1.12, 0.78, 0.92), tint(new T.CylinderGeometry(0.178, 0.178, 0.045, 24, 1, true).scale(1.08, 1, 0.9).translate(0, 0.075, 0), '#14181a')),
    head: join(ball(0.125, SKIN, 0, 0.17, 0, 0.92, 1.12, 1), ball(0.13, HAIR, 0, 0.2, -0.018, 0.96, 1.02, 1), limb(0.12, 0.058, 0.066, SKIN, -0.09), ball(0.022, SKIN, 0, 0.155, 0.125, 0.8, 1, 1), ball(0.015, '#191512', -0.043, 0.185, 0.108), ball(0.015, '#191512', 0.043, 0.185, 0.108)),
    upper: join(ball(0.085, k.shirt), limb(0.17, 0.082, 0.08, k.shirt), limb(UPPER - 0.02, 0.055, 0.046, SKIN), tint(new T.CylinderGeometry(0.0815, 0.0815, 0.022, 12, 1, true).translate(0, -0.158, 0), k.dark)),
    fore: join(ball(0.047, SKIN), limb(FORE - 0.03, 0.046, 0.034, SKIN), ball(0.048, SKIN, 0, -FORE - 0.02, 0.005, 0.75, 1.25, 1)),
    thigh: join(ball(0.108, k.shorts), limb(0.3, 0.108, 0.112, k.shorts), limb(THIGH, 0.088, 0.06, SKIN)),
    shin: join(ball(0.061, SKIN), limb(SHIN, 0.062, 0.042, SKIN), ball(0.062, SKIN, 0, -0.13, -0.018, 0.92, 1.7, 0.95), limb(0.21, 0.052, 0.046, k.socks, SHIN - 0.21)),
    foot: join(tint(new T.CapsuleGeometry(0.052, 0.17, 4, 10).rotateX(Math.PI / 2).scale(0.95, 0.85, 1).translate(0, -0.035, 0.065), SHOE), tint(new T.BoxGeometry(0.09, 0.022, 0.26).translate(0, -0.071, 0.065), '#e9ecea')),
    flag: tint(new T.PlaneGeometry(0.09, 0.42, 1, 1).translate(0, -0.21, 0), '#ffd21a'),
  };
  cache.set(k, s); return s;
}

function jersey(k: Kit, number: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!; g.fillStyle = k.shirt; g.fillRect(0, 0, 1024, 512);
  // Folds in the cloth, then side panels with a white edge, a collar and a hem.
  for (let i = 0; i < 26; i++) { const x = (i * 397) % 1024, w = 26 + ((i * 53) % 40), f = g.createLinearGradient(x, 0, x + w, 0), a = i % 2 ? '0,0,0' : '255,255,255'; f.addColorStop(0, `rgba(${a},0)`); f.addColorStop(0.5, `rgba(${a},.075)`); f.addColorStop(1, `rgba(${a},0)`); g.fillStyle = f; g.fillRect(x, 60, w, 452); }
  for (const u of [256, 768]) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(u - 41, 120, 82, 392); g.fillStyle = k.dark; g.fillRect(u - 34, 120, 68, 392); }
  g.fillStyle = k.dark; g.fillRect(0, 0, 1024, 40); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 40, 1024, 8);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const write = (x: number, y: number, size: number) => { g.save(); g.translate(x, y); g.scale(0.86, 1); g.font = `700 ${size}px "Barlow Condensed", sans-serif`; g.strokeStyle = k.dark; g.lineWidth = size * 0.075; g.strokeText(number, 0, 0, 330); g.fillStyle = '#fff'; g.fillText(number, 0, 0, 330); g.restore(); };
  write(512, 282, 290); write(0, 300, 210); write(1024, 300, 210);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export type Pose = {
  speed: number; phase: number; forward: number; lean: number;
  /** 0 standing, 1 ready stance */ crouch: number;
  /** 0 to 1, bent over the ball before the snap */ over: number;
  /** Turn of the head relative to the body. */ look: number;
  /** Extra forward bend and twist of the upper body. */ bend?: number; twist?: number;
  /** World points for the hands and how strongly to reach for them. */
  right?: { at: T.Vector3; w: number }; left?: { at: T.Vector3; w: number };
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const V = () => new T.Vector3();

type Arm = { side: 1 | -1; shoulder: T.Group; elbow: T.Group; hand: T.Object3D };
type Leg = { side: 1 | -1; hip: T.Group; knee: T.Group; ankle: T.Group };

export class Figure {
  root = new T.Group();
  private body = new T.Group(); private spine = new T.Group(); private neck = new T.Group();
  private arms: Arm[] = []; private legs: Leg[] = []; readonly flags: T.Mesh[] = [];
  private mats: T.MeshStandardMaterial[]; private shown = 1;

  constructor(kit: Kit, number: string) {
    const s = shapes(kit), skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), shirt = new T.MeshStandardMaterial({ map: jersey(kit, number), roughness: 0.7 });
    const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: T.DoubleSide });
    this.mats = [skin, shirt, cloth];
    const add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D) => { const o = new T.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; to.add(o); return o; };
    this.root.add(this.body); add(s.hips, skin, this.body);
    this.spine.position.y = 0.06; this.body.add(this.spine); add(s.torso, shirt, this.spine);
    this.neck.position.y = 0.57; this.spine.add(this.neck); add(s.head, skin, this.neck);
    for (const side of [1, -1] as const) {
      // Facing +z with y up, the player's right hand is on the -x side.
      const shoulder = new T.Group(), elbow = new T.Group(), hand = new T.Object3D();
      shoulder.position.set(-side * 0.235, 0.475, 0); elbow.position.y = -UPPER; hand.position.y = -FORE - 0.05;
      add(s.upper, skin, shoulder); add(s.fore, skin, elbow); elbow.add(hand); shoulder.add(elbow); this.spine.add(shoulder); this.arms.push({ side, shoulder, elbow, hand });
      const hip = new T.Group(), knee = new T.Group(), ankle = new T.Group();
      hip.position.set(-side * 0.095, -0.03, 0); knee.position.y = -THIGH; ankle.position.y = -SHIN;
      add(s.thigh, skin, hip); add(s.shin, skin, knee); add(s.foot, skin, ankle); knee.add(ankle); hip.add(knee); this.body.add(hip); this.legs.push({ side, hip, knee, ankle });
      const flag = add(s.flag, cloth, this.body); flag.position.set(-side * 0.2, 0.07, 0); this.flags.push(flag);
    }
  }

  hand(side: 1 | -1, out = V()) { return this.arms.find((a) => a.side === side)!.hand.getWorldPosition(out); }

  get solid() { return this.shown === 1; }

  /** Players who were not followed at this moment are drawn see-through. */
  fade(o: number) {
    if (o === this.shown) return; this.shown = o;
    for (const m of this.mats) { m.transparent = o < 1; m.opacity = o; m.depthWrite = o > 0.5; m.needsUpdate = true; }
    this.root.traverse((q) => { q.castShadow = o > 0.5; });
  }

  pose(p: Pose) {
    const v = p.speed, run = clamp((v - 0.25) / 1.6), fast = clamp(v / 8.5), still = 1 - run, crouch = p.crouch * still, over = p.over * still, sideways = Math.sqrt(Math.max(0, 1 - p.forward * p.forward)) * run;
    const reach = mix(0.28, 0.86, fast) * mix(1, 0.55, sideways), drops: number[] = [];
    for (const l of this.legs) {
      const f = p.phase + (l.side > 0 ? 0 : Math.PI), swing = (0.5 + 0.5 * Math.cos(f - 1.48 * Math.PI)) ** 1.5;
      // Ready stance: feet a little apart, one in front of the other.
      const hip = run * (mix(0.08, 0.36, fast) + reach * Math.cos(f)) + crouch * (0.62 + l.side * 0.16) + over * 1.25 + still * 0.05 * l.side;
      const knee = run * (0.14 + 0.16 * fast + mix(0.75, 1.95, fast) * swing) + crouch * 0.95 + over * 1.3 + still * 0.06;
      l.hip.rotation.set(-hip, 0, -l.side * (0.04 + 0.16 * (crouch + over) + sideways * 0.22 * (0.5 + 0.5 * Math.sin(f))));
      l.knee.rotation.x = knee;
      const planted = mix(1, clamp(0.5 + 0.75 * Math.sin(f)), run);
      l.ankle.rotation.x = -(knee - hip) * planted * 0.92 + (1 - planted) * (0.12 + 0.4 * clamp(0.5 - 0.9 * Math.cos(f)));
      drops.push(THIGH * Math.cos(hip) + SHIN * Math.cos(hip - knee) + ANKLE);
    }
    // Stand on whichever foot is lowest, with a small hop between strides when running.
    this.body.position.y = Math.max(...drops) + 0.03 + run * 0.13 * fast * Math.cos(p.phase) ** 2;
    const bend = run * mix(0.05, 0.3, fast) * (p.forward < -0.3 ? 0.4 : 1) + crouch * 0.5 + over * 1.35 + (p.bend ?? 0), twist = run * 0.16 * Math.cos(p.phase) + (p.twist ?? 0);
    this.body.rotation.set(0, 0, p.lean * run);
    this.spine.rotation.set(bend, twist, 0, 'YXZ');
    this.neck.rotation.set(-bend * 0.8, clamp(p.look, -1.15, 1.15) - twist, 0, 'YXZ');
    for (const a of this.arms) {
      const f = p.phase + (a.side > 0 ? Math.PI : 0);
      const up = run * (0.1 + mix(0.3, 0.95, fast) * Math.cos(f)) + crouch * 0.75 + over * 0.5 + still * 0.06;
      a.shoulder.rotation.set(-up, 0, -a.side * (0.12 + 0.1 * crouch + 0.05 * run)); a.elbow.rotation.set(-(run * mix(0.5, 1.6, fast) + crouch * 0.9 + still * 0.25), 0, 0);
    }
    this.flags.forEach((q, i) => { q.rotation.set(run * (0.35 + 0.75 * fast) * (p.forward < -0.3 ? -0.5 : 1) + 0.12 * run * Math.sin(p.phase * 2 + i), Math.PI / 2, 0); });
    if (p.right || p.left) {
      this.root.updateMatrixWorld(true);
      if (p.right && p.right.w > 0) this.reachFor(this.arms[0], p.right.at, p.right.w);
      if (p.left && p.left.w > 0) this.reachFor(this.arms[1], p.left.at, p.left.w);
    }
  }

  /** Bend shoulder and elbow so the hand gets to a point, as far as the arm allows. */
  private reachFor(a: Arm, world: T.Vector3, w: number) {
    const to = this.spine.worldToLocal(world.clone()).sub(a.shoulder.position), len = FORE + 0.05, d = clamp(to.length(), 0.12, UPPER + len - 0.012), dir = to.normalize();
    const inner = Math.acos(clamp((UPPER * UPPER + d * d - len * len) / (2 * UPPER * d), -1, 1)), flex = Math.PI - Math.acos(clamp((UPPER * UPPER + len * len - d * d) / (2 * UPPER * len), -1, 1));
    const out = V().set(-a.side * 0.7, -1, -0.35), fold = out.addScaledVector(dir, -out.dot(dir)).normalize().negate();
    const upper = dir.clone().multiplyScalar(Math.cos(inner)).addScaledVector(fold, -Math.sin(inner)), z = fold.clone().multiplyScalar(Math.cos(inner)).addScaledVector(dir, Math.sin(inner)), y = upper.clone().negate(), x = V().crossVectors(y, z);
    a.shoulder.quaternion.slerp(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)), w);
    a.elbow.rotation.x = mix(a.elbow.rotation.x, -flex, w);
  }

  dispose() { this.mats.forEach((m) => { m.map?.dispose(); m.dispose(); }); }
}

/** A football with white stripes and laces, pointing along +z. */
export function football() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#7b3f1d'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff'; g.fillRect(0, 44, 256, 13); g.fillRect(0, 199, 256, 13); g.fillRect(122, 92, 12, 72); for (let y = 96; y < 166; y += 13) g.fillRect(108, y, 40, 6);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  const pts = Array.from({ length: 21 }, (_, i) => { const u = (i / 20) * 2 - 1; return new T.Vector2(Math.max(0.001, 0.12 * (1 - Math.abs(u) ** 2.1) ** 0.86), u * 0.21); });
  const m = new T.Mesh(new T.LatheGeometry(pts, 20).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ map: t, roughness: 0.55 }));
  m.castShadow = true; return m;
}
