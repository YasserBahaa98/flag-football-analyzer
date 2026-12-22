// Everything around the play: sky, grass, field markings, trees and a small ground. Units are yards.
// Nothing here depends on the play, and it is all drawn by code, so there are no pictures to download.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Field } from '../core/types';

/** Where the sunlight comes from, as seen from the middle of the play. */
export const SUN = new T.Vector3(-25, 31, 19);
export const HAZE = 0xc9dbe0;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, k: number) => a + (b - a) * k, soft = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Smooth random values in two dimensions. */
function noise(seed: number) {
  const r = dice(seed), N = 256, v = Float32Array.from({ length: N * N }, r), at = (x: number, y: number) => v[(y & 255) * N + (x & 255)];
  const one = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b); return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), w); };
  return (x: number, y: number, n = 5) => { let s = 0, a = 0.5, t = 0; for (let k = 0; k < n; k++) { s += a * one(x, y); t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; } return s / t; };
}

/** A late-afternoon sky with light clouds, a glow around the sun and far hills. */
export function sky(center: number) {
  const W = 1024, H = 320, c = document.createElement('canvas'), g = c.getContext('2d')!, img = g.createImageData(W, H), n = noise(11), sun = SUN.clone().normalize(), top = [58, 124, 184], mid = [139, 186, 214], low = [222, 232, 230], hill = [118, 146, 138];
  c.width = W; c.height = H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // The picture covers a quarter circle from the horizon up. Rows sit closer together near the horizon.
    const up = ((1 - (y + 0.5) / H) ** 1.35 * Math.PI) / 2, a = (x / W) * Math.PI * 2, dx = -Math.cos(a) * Math.cos(up), dy = Math.sin(up), dz = Math.sin(a) * Math.cos(up), h = soft(0, 0.62, dy);
    const near = dx * sun.x + dy * sun.y + dz * sun.z, glow = Math.exp((near - 1) * 26) * 0.5 + Math.exp((near - 1) * 420) * 0.9 + Math.max(0, near) ** 4 * 0.1;
    const cloud = soft(0.5, 0.72, n(dx / (dy + 0.14) * 1.15 + 40, dz / (dy + 0.14) * 1.15 + 40)) * soft(0.03, 0.2, dy) * 0.78, shade = 0.86 + 0.14 * n(dx * 9 + 60, dz * 9 + 60, 3);
    const ridge = 0.022 + 0.03 * n(60 + 9 * Math.cos(a), 60 + 9 * Math.sin(a), 5), land = soft(ridge + 0.003, ridge - 0.003, dy), i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) { let v = h < 0.4 ? mix(low[k], mid[k], h / 0.4) : mix(mid[k], top[k], (h - 0.4) / 0.6); v = mix(v, 252 * shade, cloud); v += (255 - v) * clamp(glow) * [1, 0.94, 0.78][k]; img.data[i + k] = mix(v, mix([201, 219, 224][k], mix(hill[k], low[k], 0.34), soft(0, 0.04, dy)), land); }
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.wrapS = T.RepeatWrapping;
  const geo = new T.SphereGeometry(320, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, clamp(Math.asin(clamp(pos.getY(i) / 320)) / (Math.PI / 2)) ** (1 / 1.35));
  const dome = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, toneMapped: false, depthWrite: false })); dome.position.set(center, -1.5, 0); dome.renderOrder = 10; return dome;
}

/** A small seamless square of grass blades. Grey, because it only lightens and darkens the colour below it. */
function blades() {
  const S = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, r = dice(5); c.width = c.height = S; g.fillStyle = '#6e6e6e'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
  for (let i = 0; i < 15000; i++) {
    const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 5 + r() * 11, q = Math.floor(48 + r() ** 1.4 * 190); g.strokeStyle = `rgba(${q},${q},${q},.55)`; g.lineWidth = 0.8 + r() * 1.5;
    for (const ox of [0, x < 20 ? S : x > S - 20 ? -S : 0]) for (const oy of [0, y < 20 ? S : y > S - 20 ? -S : 0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a + 0.5) * l, y + oy + Math.sin(a + 0.5) * l); g.stroke(); if (!oy && y >= 20 && y <= S - 20) break; }
  }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 1; return t;
}

/** Grass: a flat colour or picture, with blades close up and uneven growth further away. */
function grass(o: T.MeshLambertMaterialParameters, detail: T.Texture) {
  const m = new T.MeshLambertMaterial(o);
  m.onBeforeCompile = (s) => {
    s.uniforms.uD = { value: detail };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D uD;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat gA=texture2D(uD,vG*.31).g, gB=texture2D(uD,vG.yx*.037+.3,4.).g, gC=texture2D(uD,vG*.0071+.6,3.).g; diffuseColor.rgb*=(.5+1.12*gA)*(.45+1.26*gB)*(.72+.64*gC);');
  };
  return m;
}

const SURROUND = '#5b7446';
/** The field itself with its painted lines, and the meadow around it. */
export function ground(f: Field, team: string) {
  const M = 7, k = Math.min(40, 4096 / (f.length + 2 * M)), c = document.createElement('canvas'), out = new T.Group(); c.width = Math.floor((f.length + 2 * M) * k); c.height = Math.floor((f.width + 2 * M) * k);
  const g = c.getContext('2d')!, X = (x: number) => (x + M) * k, Y = (y: number) => (f.width - y + M) * k;
  g.fillStyle = SURROUND; g.fillRect(0, 0, c.width, c.height);
  // Mown stripes, soft at the edges like real rollers leave them.
  const step = 5, stripe = (x: number) => { const end = x < f.endzone - 0.01 || x >= f.length - f.endzone - 0.01, even = Math.floor(x / step) % 2 === 0; return end ? (even ? '#2b5a49' : '#316552') : even ? '#527a42' : '#63894d'; };
  for (let x = 0; x < f.length; x += step) { g.fillStyle = stripe(x); g.fillRect(X(x), Y(f.width), Math.min(step, f.length - x) * k + 1, f.width * k); }
  for (let x = step; x < f.length; x += step) { const s = g.createLinearGradient(X(x) - 0.35 * k, 0, X(x) + 0.35 * k, 0), a = stripe(x - step), b = stripe(x); if (a[1] !== b[1]) continue; s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(X(x) - 0.35 * k, Y(f.width), 0.7 * k, f.width * k); }
  // The team's name across both end zones, upright when you look at them from midfield.
  const word = team.replace(/^demo\s+/i, '').toUpperCase().slice(0, 16);
  for (const [x, turn] of [[f.endzone / 2, -Math.PI / 2], [f.length - f.endzone / 2, Math.PI / 2]]) {
    const size = Math.min(f.endzone * 0.62, 6.4) * k; g.save(); g.translate(X(x), Y(f.width / 2)); g.rotate(turn); g.font = `700 ${size}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.3)';
    const wide = g.measureText(word).width, room = f.width * k * 0.8, s = Math.min(1.5, room / wide); g.scale(s, Math.min(1, s)); g.fillText(word, 0, size * 0.05); g.restore();
  }
  g.strokeStyle = 'rgba(255,255,255,.96)'; g.lineWidth = 0.13 * k; g.strokeRect(X(0), Y(f.width), f.length * k, f.width * k);
  const v = (x: number, a = 0, b = f.width) => { g.beginPath(); g.moveTo(X(x), Y(a)); g.lineTo(X(x), Y(b)); g.stroke(); };
  [f.endzone, f.length / 2, f.length - f.endzone].forEach((x) => v(x));
  g.setLineDash([0.6 * k, 0.6 * k]); g.lineWidth = 0.1 * k; [f.endzone + 5, f.length - f.endzone - 5].forEach((x) => v(x)); g.setLineDash([]);
  const tex = new T.CanvasTexture(c), detail = blades(); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  const turf = new T.Mesh(new T.PlaneGeometry(f.length + 2 * M, f.width + 2 * M), grass({ map: tex }, detail)); turf.rotation.x = -Math.PI / 2; turf.position.set(f.length / 2, 0, 0); turf.receiveShadow = true;
  // The meadow has a hole where the field lies, so the two never fight for the same place.
  const hole = new T.Path([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => new T.Vector2(a * (f.length / 2 + M), b * (f.width / 2 + M)))), round = new T.Shape().absarc(0, 0, 330, 0, Math.PI * 2); round.holes.push(hole);
  const meadow = new T.Mesh(new T.ShapeGeometry(round, 32), grass({ color: SURROUND }, detail)); meadow.rotation.x = -Math.PI / 2; meadow.position.set(f.length / 2, 0, 0); out.add(turf, meadow);
  return out;
}

const tint = (g: T.BufferGeometry, color: (x: number, y: number, z: number) => T.Color) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, a = new Float32Array(p.count * 3); q.deleteAttribute('uv'); for (let i = 0; i < p.count; i++) color(p.getX(i), p.getY(i), p.getZ(i)).toArray(a, i * 3); q.setAttribute('color', new T.BufferAttribute(a, 3)); return q; };

/** One tree, about one unit tall: a trunk and a few uneven clumps of leaves, dark below and lit on top. */
function tree(seed: number, slim: number) {
  const r = dice(seed), parts: T.BufferGeometry[] = [tint(new T.CylinderGeometry(0.025, 0.04, 0.36, 5).translate(0, 0.17, 0), () => new T.Color(0x4a3a2b))], lit = new T.Color(0xffffff), dark = new T.Color(0x3f5148), mid = new T.Vector3(0, 0.55, 0), p = new T.Vector3();
  for (let i = 0; i < 8; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.6, top = i > 6, R = top ? 0.2 : 0.15 + r() * 0.07, away = top ? 0.07 : 0.21 * slim, g = new T.IcosahedronGeometry(R, 1), pos = g.attributes.position, nor = g.attributes.normal, cx = Math.cos(a) * away, cy = top ? 0.74 + (i - 7) * 0.09 : 0.42 + (i % 2) * 0.16 + r() * 0.08, cz = Math.sin(a) * away;
    for (let j = 0; j < pos.count; j++) {
      p.fromBufferAttribute(pos, j); const w = 1 + 0.17 * Math.sin(p.x * 47 + seed + i) * Math.sin(p.y * 41 + 2 * i) * Math.sin(p.z * 53) + 0.1 * Math.sin(p.x * 19 + i * 3) * Math.cos(p.z * 23 + seed); p.multiplyScalar(w); p.set(p.x * slim + cx, p.y * 1.02 + cy, p.z * slim + cz); pos.setXYZ(j, p.x, p.y, p.z);
      p.sub(mid).normalize(); nor.setXYZ(j, p.x * 0.6 + nor.getX(j) * 0.4, p.y * 0.6 + nor.getY(j) * 0.4, p.z * 0.6 + nor.getZ(j) * 0.4);
    }
    parts.push(tint(g, (_x, y) => dark.clone().lerp(lit, soft(0.26, 0.86, y))));
  }
  return mergeGeometries(parts)!;
}

/** Trees, a stand, benches, a rail and light masts, so the eye can judge distance and height. */
export function surroundings(f: Field) {
  const out = new T.Group(), L = f.length, W = f.width, r = dice(7), m = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), leaves = new T.MeshLambertMaterial({ vertexColors: true });
  // Kept in quarters of the horizon, so only the trees in view are drawn.
  const kinds = [tree(3, 1.15), tree(8, 0.9), tree(21, 1.35)], spots: { m: T.Matrix4; c: T.Color }[][] = Array.from({ length: 12 }, () => []), N = 132;
  for (let i = 0; i < N; i++) {
    const row = i % 3, a = (i / N) * Math.PI * 2 + r() * 0.05, far = 1 + row * 0.1 + r() * 0.07, s = (row ? 11 : 7.5) * (0.75 + r() * 0.55), at = new T.Vector3(L / 2 + Math.cos(a) * (L / 2 + 58) * far, -0.2, Math.sin(a) * (W / 2 + 58) * far);
    spots[Math.min(3, Math.floor((i / N) * 4)) * 3 + Math.floor(r() * 3)].push({ m: new T.Matrix4().compose(at, q.setFromAxisAngle(up, r() * 6.3), new T.Vector3(s * 1.15, s, s * 1.15)), c: new T.Color().setHSL(0.24 + r() * 0.07, 0.3 + r() * 0.12, 0.19 + r() * 0.1) });
  }
  spots.forEach((l, i) => { if (!l.length) return; const t = new T.InstancedMesh(kinds[i % 3], leaves, l.length); l.forEach((o, j) => { t.setMatrixAt(j, o.m); t.setColorAt(j, o.c); }); t.computeBoundingSphere(); out.add(t); });
  // Built from plain boxes and drawn as one object.
  const parts: T.BufferGeometry[] = [], box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => parts.push(tint(new T.BoxGeometry(w, h, d).translate(x, y, z), () => new T.Color(c)));
  const back = -W / 2 - 13, rail = 0xe9eeec, metal = 0xaab6bb, seat = 0x2f6f96;
  for (let s = -1; s <= 1; s++) { const x = L / 2 + s * 15; for (let i = 0; i < 5; i++) { box(13, 0.09, 0.42, x, 0.5 + i * 0.42, back - i * 0.85, seat); box(13, 0.06, 0.5, x, 0.18 + i * 0.42, back + 0.45 - i * 0.85, metal); } for (let j = -2; j <= 2; j++) for (let i = 0; i < 5; i++) box(0.07, 0.5 + i * 0.42, 0.07, x + j * 3, (0.5 + i * 0.42) / 2, back - i * 0.85, metal); box(13, 0.06, 0.06, x, 3.2, back - 3.7, rail); for (const j of [-6.5, -3.2, 0, 3.2, 6.5]) box(0.06, 1.1, 0.06, x + j, 2.7, back - 3.7, rail); }
  for (const x of [L / 2 - 9, L / 2 + 9]) { box(5.5, 0.08, 0.45, x, 0.5, -W / 2 - 5.2, 0xd9dfdc); for (const j of [-2.4, 0, 2.4]) box(0.08, 0.48, 0.4, x + j, 0.24, -W / 2 - 5.2, metal); }
  const e = 15, near = W / 2 + 21, far = -W / 2 - 19; // a low rail around the ground
  for (const z of [near, far]) { box(L + 2 * e, 0.07, 0.07, L / 2, 1, z, rail); for (let x = -e; x <= L + e; x += 4) box(0.08, 1, 0.08, x, 0.5, z, rail); }
  for (const x of [-e, L + e]) { box(0.07, 0.07, near - far, x, 1, (near + far) / 2, rail); for (let z = far; z <= near; z += 4) box(0.08, 1, 0.08, x, 0.5, z, rail); }
  for (const x of [2, L - 2]) for (const z of [near + 2, far - 1]) { box(0.28, 15, 0.28, x, 7.5, z, 0x8b979b); box(3.4, 1.5, 0.25, x, 15, z, 0x59646a); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) box(0.62, 0.52, 0.1, x - 1.2 + i * 0.8, 14.65 + j * 0.7, z - Math.sign(z) * 0.18, 0xf6f8f2); }
  out.add(new T.Mesh(mergeGeometries(parts)!, new T.MeshLambertMaterial({ vertexColors: true })));
  // Soft orange pylons on the corners of the field and end zones.
  const cone = tint(new T.CylinderGeometry(0.03, 0.17, 0.5, 18).translate(0, 0.27, 0), (_x, y) => new T.Color(y > 0.24 && y < 0.4 ? 0xffffff : 0xff6416)), foot = tint(new T.BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.02, 0), () => new T.Color(0xd94c0b)), corners = [0, f.endzone, L / 2, L - f.endzone, L].flatMap((x) => [-W / 2, W / 2].map((z) => [x, z]));
  const cones = new T.InstancedMesh(mergeGeometries([cone, foot])!, new T.MeshLambertMaterial({ vertexColors: true }), corners.length); corners.forEach(([x, z], i) => cones.setMatrixAt(i, m.makeTranslation(x, 0, z))); cones.castShadow = true; out.add(cones);
  return out;
}

/** Small soft pictures laid on the grass: a shadow under the feet, and a ring that marks the team, dashed for someone who is not seen in the video. */
let marks: { shadow: T.Texture; ring: T.Texture; dashed: T.Texture; beam: T.Texture } | null = null;
export function groundMarks() {
  if (marks) return marks;
  const paint = (w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')!); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const round = (stops: [number, string][]) => (g: CanvasRenderingContext2D) => { const s = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([a, c]) => s.addColorStop(a, c)); g.fillStyle = s; g.fillRect(0, 0, 128, 128); };
  marks = {
    shadow: paint(128, 128, round([[0, 'rgba(6,20,8,.72)'], [0.35, 'rgba(6,20,8,.45)'], [1, 'rgba(6,20,8,0)']])),
    ring: paint(128, 128, round([[0, 'rgba(255,255,255,.1)'], [0.62, 'rgba(255,255,255,.2)'], [0.74, 'rgba(255,255,255,.3)'], [0.78, 'rgba(255,255,255,1)'], [0.87, 'rgba(255,255,255,1)'], [0.91, 'rgba(255,255,255,.22)'], [1, 'rgba(255,255,255,0)']])),
    dashed: paint(128, 128, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 8; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(64, 64, 54, (i * Math.PI) / 4.5, ((i + 0.55) * Math.PI) / 4.5); g.stroke(); } }),
    beam: paint(4, 128, (g) => { const s = g.createLinearGradient(0, 0, 0, 128); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(255,255,255,.62)'); g.fillStyle = s; g.fillRect(0, 0, 4, 128); }),
  };
  return marks;
}
