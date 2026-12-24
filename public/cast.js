// The contestants and the host, built from simple shapes so there is nothing to download or license.
import * as THREE from '/three.js';

const cache = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...o }));
  return cache.get(k);
}
const G = {
  ball: new THREE.SphereGeometry(1, 28, 20), low: new THREE.SphereGeometry(1, 14, 10), dome: new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 28), cone: new THREE.ConeGeometry(1, 1, 18), box: new THREE.BoxGeometry(1, 1, 1), ring: new THREE.TorusGeometry(1, 0.16, 12, 36), thin: new THREE.TorusGeometry(1, 0.07, 10, 36),
};
export function put(parent, geo, material, [x = 0, y = 0, z = 0] = [], s = 1, r = null) {
  const m = new THREE.Mesh(typeof geo === 'string' ? G[geo] : geo, material);
  m.position.set(x, y, z); if (Array.isArray(s)) m.scale.set(...s); else m.scale.setScalar(s);
  if (r) m.rotation.set(...r);
  m.castShadow = true; parent.add(m); return m;
}
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 8, 18);
const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const BLACK = '#17121f', WHITE = '#fffaf2', GOLD = '#ffc629';
const smile = new THREE.TorusGeometry(0.13, 0.021, 10, 24, Math.PI * 0.8), frown = new THREE.TorusGeometry(0.1, 0.021, 10, 24, Math.PI * 0.85), grin = new THREE.CircleGeometry(0.16, 28, Math.PI, Math.PI), tongue = new THREE.CircleGeometry(0.085, 20, Math.PI, Math.PI), oh = new THREE.CircleGeometry(0.075, 22);
const flat = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
const INK = flat('#3b0f1c'), PINK = flat('#ff6b81'), TEETH = flat('#ffffff');

function mouths(head, y, z, scale = 1) {
  const g = group(head, 0, y, z); g.scale.setScalar(scale); const m = {};
  const add = (n, ...parts) => { const h = group(g); parts.forEach((p) => { p.castShadow = false; h.add(p); }); h.visible = false; m[n] = h; };
  const ok = new THREE.Mesh(smile, INK); ok.rotation.z = Math.PI * 1.1; ok.position.y = 0.06;
  const sad = new THREE.Mesh(frown, INK); sad.rotation.z = Math.PI * 0.075; sad.position.y = -0.09;
  const a = new THREE.Mesh(grin, INK), b = new THREE.Mesh(tongue, PINK), t = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.04), TEETH);
  a.position.y = 0.04; b.position.set(0, -0.035, 0.004); t.position.set(0, 0.018, 0.005);
  const o = new THREE.Mesh(oh, INK), o2 = new THREE.Mesh(tongue, PINK); o2.scale.setScalar(0.6); o2.position.set(0, -0.02, 0.004);
  add('ok', ok); add('sad', sad); add('happy', a, b, t); add('open', o, o2); m.ok.visible = true;
  return m;
}
function eyes(head, y, z, gap, size = 1, white = WHITE) {
  return [-1, 1].map((s) => {
    const e = group(head, s * gap, y, z); e.scale.setScalar(size);
    put(e, 'ball', mat(white, { roughness: 0.25 }), [0, 0, 0], [0.105, 0.13, 0.06]);
    const p = put(e, 'low', mat(BLACK, { roughness: 0.15 }), [0, 0, 0.05], [0.052, 0.062, 0.025]);
    put(p, 'low', flat('#ffffff'), [0.35, 0.4, 0.8], 0.3); e.pupil = p; return e;
  });
}

// skin, clothes, build, and what makes each of them unmistakable from across the room
const CAST = [
  { skin: '#f3c6a6', top: '#ff7ac0', trim: '#fff1f8', w: 1.02, h: 0.92, dress(c) {
    const grey = mat('#d9d3ea', { roughness: 0.9 });
    put(c.head, 'ball', grey, [0, 0.12, -0.07], [0.47, 0.42, 0.42]); put(c.head, 'ball', grey, [0, 0.56, -0.08], 0.2); put(c.head, 'ring', mat('#ff4fa3'), [0, 0.42, -0.08], 0.12, [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) put(c.head, 'low', grey, [s * (0.36 - i * 0.12), 0.27 + i * 0.05, 0.2 + i * 0.05], 0.1);
    goggles(c.head, '#e8452e', '#9ff0ff'); put(c.body, 'low', mat(WHITE), [0, 0.28, 0.33], 0.05); pearls(c.body);
  } },
  { skin: '#e9ab7f', top: '#1d3f8f', trim: GOLD, w: 1.08, h: 1.06, dress(c) {
    const navy = mat('#17326f');
    put(c.head, 'cyl', mat(WHITE), [0, 0.35, 0], [0.42, 0.12, 0.42]); put(c.head, 'cyl', navy, [0, 0.46, 0.01], [0.52, 0.14, 0.5]); put(c.head, 'cyl', mat(BLACK, { roughness: 0.2 }), [0, 0.3, 0.27], [0.34, 0.035, 0.28], [0.25, 0, 0]);
    put(c.head, 'ball', mat(GOLD, { metalness: 0.6, roughness: 0.3 }), [0, 0.43, 0.47], [0.09, 0.07, 0.03]); hair(c.head, '#5a3018', 0.1);
    put(c.head, capsule(0.055, 0.22), mat('#5a3018'), [0, -0.07, 0.42], 1, [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) { put(c.body, 'box', mat(GOLD, { metalness: 0.5, roughness: 0.35 }), [s * 0.37, 0.33, 0], [0.2, 0.05, 0.24]); for (let i = 0; i < 2; i++) put(c.body, 'low', mat(GOLD, { metalness: 0.6, roughness: 0.3 }), [s * 0.1, 0.1 - i * 0.2, 0.36], 0.035); }
    tie(c.body, BLACK);
  } },
  { skin: '#8a5433', top: '#17c3d9', trim: '#ff2d6b', w: 0.98, h: 1.03, dress(c) {
    hair(c.head, '#120d14', 0.17); put(c.head, 'dome', mat('#ff2d6b'), [0, 0.13, 0], [0.46, 0.4, 0.46]); put(c.head, 'cyl', mat('#ff2d6b'), [0, 0.17, -0.42], [0.25, 0.04, 0.24], [-0.2, 0, 0]);
    put(c.head, 'thin', mat(WHITE), [0, 0.06, 0], [0.5, 0.53, 0.9]); for (const s of [-1, 1]) { put(c.head, 'cyl', mat(BLACK), [s * 0.48, 0, 0], [0.16, 0.13, 0.16], [0, 0, Math.PI / 2]); put(c.head, 'cyl', mat('#ff2d6b', { emissive: '#ff2d6b', emissiveIntensity: 0.6 }), [s * 0.55, 0, 0], [0.09, 0.03, 0.09], [0, 0, Math.PI / 2]); }
    put(c.body, 'thin', mat(GOLD, { metalness: 0.8, roughness: 0.25 }), [0, 0.2, 0.17], [0.23, 0.27, 0.6], [0.5, 0, 0]); put(c.body, 'cyl', mat(GOLD, { metalness: 0.8, roughness: 0.25 }), [0, -0.05, 0.37], [0.1, 0.03, 0.1], [Math.PI / 2, 0, 0]);
  } },
  { skin: '#f0c08f', top: '#7ea531', trim: '#fff1d6', w: 1.12, h: 0.96, dress(c) {
    for (const s of [-1, 1]) put(c.head, 'ball', mat('#f2efe8', { roughness: 1 }), [s * 0.4, 0.02, -0.08], [0.16, 0.22, 0.2]);
    put(c.head, 'dome', mat(BLACK), [0, 0.18, 0], [0.42, 0.26, 0.42]); put(c.head, 'box', mat(BLACK), [0, 0.45, 0], [0.86, 0.04, 0.86], [0.06, 0.7, 0]);
    put(c.head, 'cyl', mat(GOLD), [0.33, 0.33, 0.28], [0.012, 0.26, 0.012]); put(c.head, 'cone', mat(GOLD), [0.33, 0.17, 0.28], [0.05, 0.14, 0.05]);
    glasses(c.head, '#3a2416'); put(c.head, 'ball', mat('#f2efe8', { roughness: 1 }), [0, -0.12, 0.4], [0.17, 0.05, 0.06]); bow(c.body, '#e23b3b');
    for (const s of [-1, 1]) put(c.body, 'box', mat('#5d7a22'), [s * 0.19, 0.08, 0.31], [0.11, 0.5, 0.06], [0, 0, s * -0.32]);
  } },
  { skin: '#a7683d', top: '#ff6a2b', trim: '#fff1c9', w: 0.96, h: 1.08, dress(c) {
    const fro = mat('#2a150c', { roughness: 1 });
    put(c.head, 'ball', fro, [0, 0.27, -0.12], [0.66, 0.58, 0.56]); for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; put(c.head, 'low', fro, [Math.cos(a) * 0.58, 0.2 + Math.sin(a) * 0.52, -0.05], 0.18); }
    shades(c.head); for (const s of [-1, 1]) put(c.body, 'box', mat('#fff1c9'), [s * 0.2, 0.3, 0.27], [0.24, 0.17, 0.04], [0.3, 0, s * 0.55]);
    put(c.body, 'cone', mat('#a7683d'), [0, 0.14, 0.29], [0.13, 0.34, 0.09], [Math.PI, 0, 0]); put(c.body, 'cyl', mat(GOLD, { metalness: 0.8, roughness: 0.25 }), [0, 0.02, 0.38], [0.07, 0.03, 0.07], [Math.PI / 2, 0, 0]);
  } },
  { skin: '#ffd3bd', top: '#5b2a86', trim: '#ffffff', w: 0.94, h: 1.1, dress(c) {
    hair(c.head, '#8b8390', 0.05); put(c.head, 'cyl', mat(BLACK, { roughness: 0.3 }), [0, 0.32, 0], [0.62, 0.05, 0.62]); put(c.head, 'cyl', mat(BLACK, { roughness: 0.3 }), [0, 0.62, 0], [0.38, 0.6, 0.38]); put(c.head, 'cyl', mat('#e8213a'), [0, 0.41, 0], [0.392, 0.12, 0.392]);
    put(c.head, 'thin', mat(GOLD, { metalness: 0.8, roughness: 0.2 }), [0.16, 0.06, 0.45], 0.14); put(c.head, 'cyl', mat(GOLD), [0.3, -0.18, 0.36], [0.008, 0.34, 0.008]);
    for (const s of [-1, 1]) { put(c.head, capsule(0.05, 0.13), mat('#8b8390'), [s * 0.1, -0.09, 0.42], 1, [0, 0, s * 1.25]); put(c.head, 'low', mat('#8b8390'), [s * 0.22, -0.02, 0.4], 0.05); }
    bow(c.body, '#ffffff'); put(c.body, 'low', mat('#ff3b55'), [-0.25, 0.17, 0.33], 0.07); put(c.body, 'cone', mat(WHITE), [0, 0.08, 0.3], [0.14, 0.4, 0.08], [Math.PI, 0, 0]);
  } },
  { skin: '#f7c9ae', top: '#20d9a0', trim: '#ff3fa4', w: 0.9, h: 1.0, dress(c) {
    const pink = mat('#ff2f9e', { emissive: '#ff2f9e', emissiveIntensity: 0.35 });
    for (let i = 0; i < 7; i++) { const a = -0.75 + i * 0.36; put(c.head, 'cone', i % 2 ? mat('#ffe14a', { emissive: '#ffb000', emissiveIntensity: 0.3 }) : pink, [0, Math.cos(a) * 0.6, -Math.sin(a) * 0.52 + 0.03], [0.12, 0.46, 0.17], [-a, 0, 0]); }
    hair(c.head, '#3b2340', 0.02); for (const s of [-1, 1]) { put(c.head, 'ring', mat('#ffe14a', { emissive: '#ffe14a', emissiveIntensity: 0.4 }), [s * 0.43, -0.2, 0.05], 0.09, [0, Math.PI / 2, 0]); put(c.head, 'low', mat('#ff8fb5'), [s * 0.25, -0.1, 0.34], [0.07, 0.05, 0.03]); }
    put(c.body, 'box', mat('#ffe14a', { emissive: '#ffe14a', emissiveIntensity: 0.25 }), [0, 0.02, 0.33], [0.36, 0.08, 0.06], [0, 0, 0.5]); put(c.body, 'ring', mat(BLACK), [0, 0.36, 0], [0.2, 0.2, 0.3], [Math.PI / 2, 0, 0]);
  } },
  { skin: '#f6bf9d', top: '#2d6cff', trim: '#ffffff', w: 1.24, h: 1.0, dress(c) {
    const ginger = mat('#e0692a', { roughness: 1 });
    put(c.head, 'dome', mat('#1f4fd1', { roughness: 0.95 }), [0, 0.12, 0], [0.47, 0.42, 0.47]); put(c.head, 'cyl', mat(WHITE, { roughness: 0.95 }), [0, 0.18, 0], [0.485, 0.14, 0.485]); put(c.head, 'low', mat(WHITE, { roughness: 1 }), [0, 0.58, 0], 0.14);
    for (let i = 0; i < 9; i++) { const a = -1.35 + i * 0.3375; put(c.head, 'low', ginger, [Math.sin(a) * 0.36, -0.27 - Math.cos(a) * 0.1, Math.cos(a) * 0.31], 0.14); }
    put(c.head, capsule(0.05, 0.2), ginger, [0, -0.085, 0.425], 1, [0, 0, Math.PI / 2]); put(c.body, 'ring', mat(WHITE, { roughness: 0.95 }), [0, 0.37, 0.02], [0.28, 0.26, 0.5], [Math.PI / 2, 0, 0]);
    put(c.body, 'box', mat(WHITE), [0, 0, 0.36], [0.62, 0.09, 0.05]);
  } },
];
function hair(h, c, back) { put(h, 'dome', mat(c, { roughness: 0.95 }), [0, 0.06, -0.05 - back * 0.2], [0.455, 0.41 + back * 0.2, 0.45]); put(h, 'ball', mat(c, { roughness: 0.95 }), [0, 0, -0.14], [0.42, 0.4, 0.34]); }
function goggles(h, strap, glass) { put(h, 'thin', mat(strap), [0, 0.07, 0], [0.455, 0.45, 1.1], [Math.PI / 2, 0, 0]); for (const s of [-1, 1]) { put(h, 'ring', mat(strap), [s * 0.17, 0.07, 0.42], 0.145); put(h, 'cyl', new THREE.MeshPhysicalMaterial({ color: glass, transparent: true, opacity: 0.28, roughness: 0.05 }), [s * 0.17, 0.07, 0.43], [0.14, 0.02, 0.14], [Math.PI / 2, 0, 0]); } }
function glasses(h, c) { for (const s of [-1, 1]) put(h, 'thin', mat(c), [s * 0.16, 0.07, 0.45], 0.135); put(h, 'box', mat(c), [0, 0.09, 0.46], [0.07, 0.02, 0.02]); }
function shades(h) { const m = mat('#0d0a14', { roughness: 0.08, metalness: 0.4 }); for (const s of [-1, 1]) put(h, 'ball', m, [s * 0.17, 0.07, 0.43], [0.165, 0.12, 0.05]); put(h, 'box', mat(GOLD, { metalness: 0.7, roughness: 0.3 }), [0, 0.12, 0.45], [0.62, 0.025, 0.03]); }
function pearls(b) { for (let i = 0; i < 9; i++) { const a = -1.1 + i * 0.275; put(b, 'low', mat(WHITE, { roughness: 0.2 }), [Math.sin(a) * 0.24, 0.36 - Math.cos(a) * 0.1, 0.12 + Math.cos(a) * 0.2], 0.038); } }
function bow(b, c) { for (const s of [-1, 1]) put(b, 'cone', mat(c), [s * 0.1, 0.33, 0.3], [0.09, 0.17, 0.05], [0, 0, s * Math.PI / 2]); put(b, 'low', mat(c), [0, 0.33, 0.32], 0.045); }
function tie(b, c) { put(b, 'cone', mat(c), [0, 0.09, 0.36], [0.07, 0.44, 0.03]); put(b, 'low', mat(c), [0, 0.33, 0.33], 0.05); }

const POSES = { // [shoulder forward, shoulder out, elbow] for left then right
  rest: [[-0.45, -0.18, -1.0], [-0.45, 0.18, -1.0]], cheer: [[-0.15, -2.55, -0.35], [-0.15, 2.55, -0.35]], slam: [[-0.45, -0.2, -1.0], [-1.25, -0.28, -0.12]],
  sad: [[0.05, -0.12, -0.15], [0.05, 0.12, -0.15]], hold: [[-1.3, 0.3, -0.75], [-1.3, -0.3, -0.75]], point: [[-0.4, -0.35, -1.2], [-1.62, 0.12, -0.05]], think: [[-0.45, -0.18, -1.2], [-1.05, -0.35, -2.15]],
  clap: [[-1.15, 0.38, -0.9], [-1.15, -0.38, -0.9]], throw: [[-0.6, -0.5, -0.8], [-3.0, 0.2, -0.4]], fall: [[-0.4, -2.75, 0], [-0.4, 2.75, 0]], scared: [[-2.2, 0.3, -1.7], [-2.2, -0.3, -1.7]], dance: [[-0.3, -2.2, -0.9], [-0.3, 2.2, -0.9]], mic: [[-0.8, -0.05, -1.95], [-0.5, 0.55, -1.0]],
};
function limb(parent, side, sleeve, hand, y, x) {
  const s = group(parent, side * x, y, 0); s.rotation.order = 'ZXY';
  put(s, capsule(0.098, 0.2), sleeve, [0, -0.16, 0]);
  const e = group(s, 0, -0.32, 0); put(e, capsule(0.085, 0.17), sleeve, [0, -0.13, 0]); put(e, 'ball', hand, [0, -0.31, 0], [0.115, 0.125, 0.115]); put(e, 'low', hand, [side * -0.09, -0.27, 0.05], 0.05);
  return { s, e };
}
class Puppet {
  constructor() { this.root = new THREE.Group(); this.pose = 'rest'; this.mood = 'ok'; this.seed = Math.random() * 100; this.energy = 1; this.look = 0; this.hop = 0; this.blinkAt = 1 + Math.random() * 3; }
  setMouth(n) { if (this.shown === n) return; this.shown = n; for (const [k, m] of Object.entries(this.mouths)) m.visible = k === n; }
  update(t, dt) {
    const P = POSES[this.pose] ?? POSES.rest, k = 1 - Math.exp(-dt * (this.pose === 'slam' ? 26 : 11)), b = Math.sin(t * 2.3 + this.seed);
    [this.armL, this.armR].forEach((a, i) => {
      let [f, o, e] = P[i];
      if (this.pose === 'cheer') { f += Math.sin(t * 11 + i * 1.4 + this.seed) * 0.22; } else if (this.pose === 'dance') { const w = Math.sin(t * 6 + this.seed); f += w * 0.5 * (i ? 1 : -1); e += w * 0.7 * (i ? 1 : -1); } else if (this.pose === 'clap') { o += (i ? 1 : -1) * Math.abs(Math.sin(t * 10 + this.seed)) * 0.34; } else if (this.pose === 'scared') f += Math.sin(t * 34) * 0.05; else f += b * 0.03;
      a.s.rotation.x += (f - a.s.rotation.x) * k; a.s.rotation.z += (o - a.s.rotation.z) * k; a.e.rotation.x += (e - a.e.rotation.x) * k;
    });
    const nod = this.pose === 'sad' ? 0.36 : this.pose === 'cheer' ? -0.16 : 0;
    this.head.rotation.x += (nod + b * 0.02 - this.head.rotation.x) * k * 0.7; this.head.rotation.y += (this.look - this.head.rotation.y) * k * 0.6; this.head.rotation.z += (Math.sin(t * 1.3 + this.seed) * 0.045 - this.head.rotation.z) * k;
    this.torso.rotation.z += ((this.pose === 'dance' ? Math.sin(t * 6 + this.seed) * 0.17 : 0) - this.torso.rotation.z) * k;
    const jump = this.pose === 'dance' ? Math.abs(Math.sin(t * 6 + this.seed)) * 0.26 : this.pose === 'cheer' ? Math.abs(Math.sin(t * 6.5 + this.seed)) * 0.17 : 0;
    this.torso.position.y = this.base + jump + b * 0.012; this.body.scale.y = 1 + b * 0.012;
    if (t > this.blinkAt) { const q = (t - this.blinkAt) / 0.14; const open = q > 1 ? 1 : Math.abs(q * 2 - 1); this.eyes.forEach((e) => { e.scale.y = e.size * Math.max(0.08, open); }); if (q > 1) this.blinkAt = t + 1.5 + Math.random() * 4; }
    if (this.talking) this.setMouth(Math.sin(t * 21) + Math.sin(t * 13.7) > -0.2 ? 'open' : 'ok'); else this.setMouth(this.pose === 'scared' ? 'open' : this.mood);
  }
}
export function contestant(i) {
  const d = CAST[i], c = new Puppet(), skin = mat(d.skin), top = mat(d.top, { roughness: 0.75 });
  c.base = 1.02; c.torso = group(c.root, 0, c.base, 0); c.torso.scale.set(d.w, d.h, d.w * 0.96);
  c.body = group(c.torso, 0, 0.22, 0); put(c.body, capsule(0.335, 0.4), top); put(c.body, 'cyl', skin, [0, 0.52, 0], [0.13, 0.2, 0.13]); put(c.body, 'cyl', mat('#2a2140'), [0, -0.55, 0], [0.32, 0.5, 0.3]);
  c.armL = limb(c.body, -1, top, skin, 0.28, 0.36); c.armR = limb(c.body, 1, top, skin, 0.28, 0.36);
  c.head = group(c.body, 0, 0.93, 0.02); c.head.scale.set(1.12 / d.w, 1.12 / d.h, 1.12 / d.w);
  put(c.head, 'ball', skin, [0, 0, 0], [0.44, 0.45, 0.42]); for (const s of [-1, 1]) put(c.head, 'low', skin, [s * 0.44, 0, 0], [0.08, 0.11, 0.07]);
  put(c.head, 'low', mat(d.skin, { roughness: 0.4 }), [0, -0.02, 0.45], [0.075, 0.07, 0.07]);
  c.eyes = eyes(c.head, 0.08, 0.385, 0.165); c.eyes.forEach((e) => { e.size = 1; });
  c.mouths = mouths(c.head, -0.2, 0.425); d.dress(c);
  // Soot and pie wait here until they are needed.
  c.pie = [0, 1].map((n) => { const p = group(c.head, n ? -0.08 : 0.05, n ? 0.12 : -0.03, 0.4), cream = mat('#fff4dc', { roughness: 0.5 }); p.visible = false; for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.28 + n; put(p, 'low', cream, [Math.cos(a) * 0.24, Math.sin(a) * 0.23, -Math.abs(Math.cos(a)) * 0.07], [0.12, 0.12 + (k % 3) * 0.03, 0.07]); } put(p, 'ball', cream, [0, 0, 0.02], [0.25, 0.24, 0.1]); put(p, 'low', mat('#d8203c'), [0.02, 0.12, 0.12], 0.06); for (const s of [-1, 1]) put(p, 'low', cream, [s * 0.12, -0.3, -0.02], [0.05, 0.13, 0.05]); return p; });
  c.soot = group(c.head); c.soot.visible = false; for (let k = 0; k < 7; k++) { const a = k * 2.4; put(c.soot, 'low', mat('#1b1720', { roughness: 1 }), [Math.cos(a) * 0.27, Math.sin(a) * 0.25, 0.36 - Math.abs(Math.cos(a)) * 0.05], [0.11, 0.09, 0.04]); }
  return c;
}
export function host() {
  const c = new Puppet(), suit = mat('#7a35d6', { roughness: 0.4, metalness: 0.1 }), lapel = mat('#ffc629', { metalness: 0.5, roughness: 0.3 }), glove = mat(WHITE);
  c.base = 1.05; c.torso = group(c.root, 0, c.base, 0); c.torso.scale.setScalar(1.12);
  c.body = group(c.torso, 0, 0.25, 0); put(c.body, capsule(0.34, 0.46), suit); put(c.body, 'cone', mat(WHITE), [0, 0.12, 0.27], [0.17, 0.5, 0.1], [Math.PI, 0, 0]); bow(c.body, '#f2263a');
  for (const s of [-1, 1]) { put(c.body, 'box', lapel, [s * 0.16, 0.12, 0.31], [0.07, 0.46, 0.04], [0, 0, s * -0.3]); put(c.root, capsule(0.12, 0.5), suit, [s * 0.18, 0.42, 0]); put(c.root, 'ball', mat(BLACK, { roughness: 0.15 }), [s * 0.19, 0.08, 0.08], [0.15, 0.09, 0.24]); }
  for (let i = 0; i < 2; i++) put(c.body, 'low', lapel, [0, -0.12 - i * 0.16, 0.345], 0.03);
  c.armL = limb(c.body, -1, suit, glove, 0.32, 0.38); c.armR = limb(c.body, 1, suit, glove, 0.32, 0.38);
  const mic = group(c.armL.e, 0, -0.36, 0.06); mic.rotation.x = 1.25; put(mic, 'cyl', mat(BLACK), [0, 0, 0], [0.035, 0.26, 0.035]); put(mic, 'low', mat('#c9c9d6', { metalness: 0.8, roughness: 0.3 }), [0, 0.17, 0], 0.075);
  // His head is the big red button itself.
  c.head = group(c.body, 0, 0.82, 0); put(c.head, 'cyl', mat('#201433', { roughness: 0.3 }), [0, -0.08, 0], [0.5, 0.18, 0.48]); put(c.head, 'cyl', lapel, [0, 0.03, 0], [0.47, 0.05, 0.45]);
  put(c.head, 'dome', new THREE.MeshPhysicalMaterial({ color: '#ff1f35', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: '#a00014', emissiveIntensity: 0.35 }), [0, 0.04, 0], [0.45, 0.62, 0.43]);
  c.eyes = eyes(c.head, 0.36, 0.31, 0.15, 1.12); c.eyes.forEach((e) => { e.size = 1.12; e.rotation.x = -0.35; });
  for (const s of [-1, 1]) put(c.head, capsule(0.026, 0.11), mat('#5c0410'), [s * 0.15, 0.56, 0.24], 1, [0, 0, Math.PI / 2 + s * 0.2]);
  c.mouths = mouths(c.head, 0.17, 0.425, 1.05); c.pose = 'mic'; return c;
}
export function bomb() {
  const g = new THREE.Group(), b = new THREE.Group(); g.add(b); g.shell = put(b, 'ball', new THREE.MeshStandardMaterial({ color: '#1c1826', roughness: 0.25, metalness: 0.35, emissive: '#ff2200', emissiveIntensity: 0 }), [0, 0, 0], 0.36);
  put(b, 'cyl', mat('#3b3548', { metalness: 0.4 }), [0.12, 0.35, 0], [0.11, 0.12, 0.11], [0, 0, -0.35]); g.fuse = put(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.14, 0.4, 0), new THREE.Vector3(0.2, 0.56, 0), new THREE.Vector3(0.34, 0.6, 0.03), new THREE.Vector3(0.42, 0.72, 0)]), 14, 0.026, 8), mat('#e8c27a'));
  put(b, 'low', flat('#ffffff'), [-0.13, 0.17, 0.27], [0.06, 0.09, 0.03]); g.tip = new THREE.Vector3(0.42, 0.73, 0); g.inner = b; return g;
}
export function crown() {
  const g = new THREE.Group(), gold = mat('#ffc629', { metalness: 0.75, roughness: 0.22, emissive: '#8a5200', emissiveIntensity: 0.55 });
  put(g, new THREE.CylinderGeometry(0.34, 0.3, 0.16, 32, 1, true), mat('#ffc629', { metalness: 0.75, roughness: 0.22, emissive: '#8a5200', emissiveIntensity: 0.55, side: THREE.DoubleSide })); put(g, 'ring', gold, [0, -0.08, 0], [0.3, 0.3, 0.3], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; put(g, 'cone', gold, [Math.sin(a) * 0.345, 0.2, Math.cos(a) * 0.345], [0.1, 0.26, 0.05], [0, a, 0]); put(g, 'low', mat('#fff6e6', { roughness: 0.2 }), [Math.sin(a) * 0.35, 0.34, Math.cos(a) * 0.35], 0.04); put(g, 'low', mat(['#f2263a', '#2b78ff', '#17b862'][i % 3], { roughness: 0.15, emissive: ['#7a0010', '#0a2a80', '#045a26'][i % 3], emissiveIntensity: 0.6 }), [Math.sin(a + 0.39) * 0.325, 0, Math.cos(a + 0.39) * 0.325], 0.045); }
  return g;
}
export function pie() { const g = new THREE.Group(); put(g, 'cyl', mat('#c98a45'), [0, 0, 0], [0.27, 0.09, 0.27]); put(g, 'dome', mat('#fff4dc'), [0, 0.03, 0], [0.25, 0.17, 0.25]); put(g, 'low', mat('#d8203c'), [0, 0.2, 0], 0.06); return g; }
