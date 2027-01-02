// Procedural stand-ins and street furniture, each a single mesh for instancing.
import { createMesh, rgb } from './mesh.js';
import { K } from './layers.js';

const done = (fn) => { const m = createMesh(256); fn(m); return m.finish(); };

export function propModels() {
  const tree = (cards) => done((m) => {
    m.mat('#584639'); m.cyl(0, 0, 0, 0.185, 0.105, 2.8, cards > 2 ? 6 : 4, false);
    m.mat('#ffffff', 0, K.leaves);
    for (let i = 0; i < cards; i++) {
      const a = i * Math.PI / cards, x = Math.cos(a) * 2.62, z = Math.sin(a) * 2.62;
      // Foliage normals point up so every card is lit alike.
      m.normal(0, 1, 0);
      const k = m.vert(-x, 1.8, -z, 0, 1); m.vert(x, 1.8, z, 1, 1); m.vert(x, 7.05, z, 1, 0); m.vert(-x, 7.05, -z, 0, 0);
      m.tri(k, k + 1, k + 2); m.tri(k, k + 2, k + 3);
    }
  });
  return {
    tree: tree(3), treeFar: tree(2),
    lamp: done((m) => {
      m.mat('#717877'); m.cyl(0, 0, 0, 0.09, 0.05, 5.2, 6, false); m.cyl(0, 0, 0, 0.16, 0.11, 0.4, 6);
      m.beam([0, 5.1, 0], [0, 5.7, 0.6], 0.045); m.beam([0, 5.7, 0.6], [0, 5.95, 1.3], 0.045); m.beam([0, 5.95, 1.3], [0, 5.95, 1.9], 0.045);
      m.blob(0, 5.95, 2.05, 0.24, 0.12, 0.46, 6, 3);
      m.mat('#fff0ce', 0, K.lamp); m.box(0, 5.8, 2.05, 0.3, 0.06, 0.55, 1, true);
    }),
    post: done((m) => {
      m.mat('#2c3230'); m.cyl(0, 0, 0, 0.2, 0.12, 0.7, 6); m.cyl(0, 0.7, 0, 0.08, 0.06, 3.3, 6, false); m.cyl(0, 3.95, 0, 0.08, 0.2, 0.15, 6, false);
      m.mat('#fff0ce', 0, K.lamp); m.cyl(0, 4.1, 0, 0.16, 0.24, 0.55, 6, false);
      m.mat('#2c3230'); m.cyl(0, 4.65, 0, 0.3, 0.03, 0.35, 6, false);
    }),
    pole: done((m) => {
      m.mat('#4c4036'); m.cyl(0, 0, 0, 0.16, 0.11, 9.2, 5); m.box(0, 8.42, 0, 1.85, 0.12, 0.12, 1, true);
      m.mat('#6e7478'); m.cyl(0.3, 7.05, 0, 0.22, 0.22, 0.78, 6);
    }),
    bench: done((m) => {
      m.mat('#705b45'); m.box(0, 0.44, 0, 1.65, 0.06, 0.42, 1, true); m.box(0, 0.6, 0.2, 1.65, 0.32, 0.05);
      m.mat('#363f3e'); for (const s of [-1, 1]) m.box(s * 0.64, 0, 0, 0.06, 0.5, 0.46);
    }),
    bin: done((m) => { m.mat('#384342'); m.cyl(0, 0, 0, 0.24, 0.26, 0.84, 8, false); m.mat('#4c5853'); m.cyl(0, 0.84, 0, 0.29, 0.22, 0.12, 8); }),
    hydrant: done((m) => {
      m.mat('#a43228'); m.cyl(0, 0, 0, 0.13, 0.12, 0.62, 6, false);
      m.mat('#bfa26a'); m.box(0, 0.42, 0, 0.38, 0.12, 0.16); m.cyl(0, 0.62, 0, 0.15, 0.04, 0.12, 6, false);
    }),
    stop: done((m) => {
      m.mat('#7d858a'); m.cyl(0, 0, 0, 0.035, 0.035, 2.55, 4, false);
      const oct = (r, z, col) => {
        m.mat(col); m.normal(0, 0, 1);
        const c = m.vert(0, 2.35, z);
        for (let i = 0; i <= 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, k = m.vert(Math.cos(a) * r, 2.35 + Math.sin(a) * r, z); if (i) m.tri(c, k - 1, k); }
      };
      oct(0.36, 0.04, '#e8e6df'); oct(0.32, 0.05, '#a82024');
      m.mat('#f0eee8'); m.box(0, 2.31, 0.06, 0.36, 0.08, 0.01);
    }),
    signal: done((m) => {
      // Mast arm reaching from the pole (x=0) toward -x over the lane is built separately.
      m.mat('#e6ad27'); m.box(0, -0.775, 0, 0.72, 1.55, 0.08, 1, true);
      m.mat('#14191f'); m.box(0, -0.695, 0.05, 0.55, 1.39, 0.3, 1, true);
    }),
    bulb: done((m) => { m.mat('#ffffff', 0, K.glow); m.box(0, -0.5, 0, 1, 1, 1, 1, true); }),
    gem: done((m) => {
      m.mat('#d7ec9e', 0, K.unlit);
      const r = 0.28, top = [0, r * 1.3, 0], bot = [0, -r * 1.3, 0];
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2, b = a + Math.PI / 2, p = [Math.cos(a) * r, 0, Math.sin(a) * r], q = [Math.cos(b) * r, 0, Math.sin(b) * r];
        m.face(q, p, top); m.face(p, q, bot);
      }
    }),
    umbrella: done((m) => {
      m.mat('#ffffff', 0, K.paint); m.cyl(0, 0, 0, 0.62, 0.3, 0.2, 8, false); m.cyl(0, 0.2, 0, 0.3, 0, 0.08, 8, false);
      m.mat('#222222'); m.cyl(0, -0.85, 0, 0.012, 0.012, 0.9, 3, false);
    }),
  };
}

// Lofted hull through cross-sections [z, halfWidth, bottom, top, topInset].
function hull(m, secs) {
  const ring = ([z, w, b, t, i = 0]) => [[-w, b, z], [-w, b + (t - b) * 0.55, z], [-w + i, t, z], [w - i, t, z], [w, b + (t - b) * 0.55, z], [w, b, z]];
  for (let s = 1; s < secs.length; s++) {
    const A = ring(secs[s - 1]), B = ring(secs[s]);
    for (let k = 0; k < 5; k++) m.quad(A[k], B[k], B[k + 1], A[k + 1]);
  }
  const A = ring(secs[0]), B = ring(secs.at(-1));
  m.quad(A[0], A[5], A[4], A[1], 0, 0, 1, 1, [0, 0, -1]); m.quad(A[1], A[4], A[3], A[2], 0, 0, 1, 1, [0, 0, -1]);
  m.quad(B[5], B[0], B[1], B[4], 0, 0, 1, 1, [0, 0, 1]); m.quad(B[4], B[1], B[2], B[3], 0, 0, 1, 1, [0, 0, 1]);
}

const SHAPES = {
  Compact: { len: 4.0, w: 0.9, belt: 0.98, roof: 1.48, cab: [-1.75, -1.4, 0.35, 1.05] },
  Pickup: { len: 4.4, w: 0.98, belt: 1.15, roof: 1.8, cab: [-0.35, -0.25, 0.6, 1.15], bed: true },
  'Cargo van': { len: 4.4, w: 0.98, belt: 1.15, roof: 2.1, cab: [-2.15, -2.1, 1.0, 1.6], van: true },
  'Sports coupe': { len: 4.3, w: 0.96, belt: 0.85, roof: 1.28, cab: [-1.6, -0.7, 0.2, 0.95] },
  y: { len: 4.6, w: 0.95, belt: 1.02, roof: 1.58, cab: [-2.1, -1.2, 0.3, 1.25] },
  three: { len: 4.6, w: 0.93, belt: 0.95, roof: 1.46, cab: [-1.9, -1.0, 0.3, 1.3] },
  x: { len: 4.6, w: 0.98, belt: 1.05, roof: 1.6, cab: [-2.05, -1.3, 0.3, 1.15] },
  truck: { len: 4.6, w: 1.0, belt: 1.2, roof: 1.75, cab: [-2.2, -0.1, 0.1, 1.6] },
};

export function carModel(kind) {
  const s = SHAPES[kind] || SHAPES.Compact, h = s.len / 2, w = s.w, [c0, c1, c2, c3] = s.cab;
  return done((m) => {
    m.mat('#ffffff', 0, K.paint);
    hull(m, [[-h, w * 0.86, 0.38, s.belt - 0.12, 0.06], [-h + 0.3, w, 0.3, s.belt, 0.05], [h - 0.5, w, 0.3, s.belt - 0.04, 0.06], [h, w * 0.84, 0.36, s.belt - 0.25, 0.1]]);
    if (s.van) hull(m, [[c0, w * 0.98, s.belt - 0.1, s.roof, 0.1], [0.3, w * 0.98, s.belt - 0.1, s.roof, 0.1]]);
    else hull(m, [[c1, w * 0.74, s.roof - 0.04, s.roof + 0.02, 0.04], [c2, w * 0.74, s.roof - 0.04, s.roof + 0.02, 0.04]]);
    if (s.bed) { m.mat('#2a2d30'); m.box(0, s.belt, (-h + c0) / 2, w * 1.6, 0.02, c0 + h - 0.3); }
    m.mat('#18232b', 0, K.glass);
    hull(m, [[s.van ? 0.3 : c0, w * 0.9, s.belt - 0.05, s.van ? s.roof - 0.05 : s.belt, 0.12], [s.van ? 0.31 : c1, w * 0.88, s.belt - 0.05, s.roof - 0.02, 0.16], [c2, w * 0.88, s.belt - 0.05, s.roof - 0.02, 0.16], [c3, w * 0.9, s.belt - 0.08, s.belt - 0.03, 0.1]]);
    for (const side of [-1, 1]) {
      m.mat('#e8eef2', 0, K.head); m.box(side * w * 0.58, s.belt - 0.36, h, 0.4, 0.1, 0.04);
      m.mat('#98221c', 0, K.tail); m.box(side * w * 0.58, s.belt - 0.3, -h, 0.42, 0.12, 0.04);
      for (const z of [-1.35, 1.35]) {
        m.mat('#1a1d1f'); m.beam([side * (w - 0.2), 0.34, z], [side * (w + 0.03), 0.34, z], 0.36, 8);
        m.mat('#9aa2a6', 0, K.metal);
        m.normal(side, 0, 0);
        const c = m.vert(side * (w + 0.04), 0.34, z);
        for (let i = 0; i <= 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, k = m.vert(side * (w + 0.04), 0.34 + Math.cos(a) * 0.34, z + Math.sin(a) * 0.34); if (i) m.tri(c, k - 1, k); }
      }
    }
    m.mat('#23272a'); m.box(0, 0.3, h - 0.02, w * 1.7, 0.14, 0.1); m.box(0, 0.3, -h + 0.02, w * 1.7, 0.14, 0.1);
  });
}

// ---------- procedural people ----------
// Uses the same vertex layout and 22-bone order as baked characters.
export const BONES = 22;
const JOINTS = [
  [0, 0.98, 0], [0, 1.08, 0], [0, 1.2, 0], [0, 1.32, 0], [0, 1.5, 0], [0, 1.58, 0],
  [0.06, 1.45, 0], [0.2, 1.44, 0], [0.22, 1.16, 0], [0.23, 0.9, 0],
  [-0.06, 1.45, 0], [-0.2, 1.44, 0], [-0.22, 1.16, 0], [-0.23, 0.9, 0],
  [0.1, 0.95, 0], [0.1, 0.52, 0], [0.1, 0.09, 0], [0.1, 0.03, 0.12],
  [-0.1, 0.95, 0], [-0.1, 0.52, 0], [-0.1, 0.09, 0], [-0.1, 0.03, 0.12],
];
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];

export function personModel(v) {
  const palette = [v.jacket, v.shirt, v.pants, v.shoes, v.skin, v.hair].map(rgb);
  const P = [], N = [], U = [], J = [], I = [];
  // Tapered limb between two heights with an elliptical section.
  const limb = (bone, col, x, y0, y1, r0, r1, z = 0, depth = 1, seg = 7) => {
    const base = P.length / 3, rows = [[y0, r0 * 0.6, -0.7], [y0 + (y1 - y0) * 0.08, r0, 0], [y1 - (y1 - y0) * 0.08, r1, 0], [y1, r1 * 0.6, 0.7]];
    rows.forEach(([y, r, ny], j) => {
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        P.push(x + c * r, y, z + s * r * depth); N.push(c, ny, s); U.push((col + 0.5) / 8, 0.5); J.push(bone);
        if (i && j) { const k = base + j * (seg + 1) + i, q = k - seg - 1; I.push(q - 1, k - 1, k, q - 1, k, q); }
      }
    });
  };
  limb(0, 2, 0, 0.86, 1.06, 0.17, 0.165, 0, 0.68);
  limb(2, 0, 0, 0.98, 1.5, 0.175, 0.2, 0, 0.62, 8);
  limb(3, 1, 0, 1.3, 1.5, 0.06, 0.07, 0.075, 0.8, 5);
  limb(4, 4, 0, 1.46, 1.6, 0.055, 0.05);
  limb(5, 4, 0, 1.56, 1.8, 0.085, 0.1, 0.01, 1.1, 8);
  if (v.hairStyle !== 'bald') limb(5, 5, 0, 1.68, 1.83, 0.108, 0.1, -0.012, 1.12, 8);
  if (v.hairStyle === 'ponytail') limb(5, 5, 0, 1.5, 1.74, 0.03, 0.04, -0.13);
  for (const [s, o, l] of [[1, 0, 0], [-1, 4, 4]]) {
    limb(7 + o, 0, s * 0.225, 1.14, 1.48, 0.055, 0.065);
    limb(8 + o, 0, s * 0.23, 0.9, 1.18, 0.045, 0.055);
    limb(9 + o, 4, s * 0.23, 0.78, 0.92, 0.035, 0.04);
    limb(14 + l, 2, s * 0.1, 0.5, 0.98, 0.07, 0.095);
    limb(15 + l, 2, s * 0.1, 0.08, 0.55, 0.055, 0.07);
    limb(16 + l, 3, s * 0.1, 0, 0.11, 0.06, 0.055, 0.05, 2.1);
  }
  const n = P.length / 3, box = [-0.5, 0, -0.5, 0.5, 2, 0.5];
  const vb = new ArrayBuffer(n * 24), u16 = new Uint16Array(vb), i8 = new Int8Array(vb), u8 = new Uint8Array(vb);
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    for (let k = 0; k < 3; k++) { u16[i * 12 + k] = (P[i * 3 + k] - box[k]) / (box[k + 3] - box[k]) * 65535; i8[i * 24 + 8 + k] = N[i * 3 + k] / l * 127; }
    u16[i * 12 + 6] = U[i * 2] * 65535; u16[i * 12 + 7] = 32768;
    u8[i * 24 + 16] = J[i]; u8[i * 24 + 20] = 255;
  }
  const pixels = new Uint8Array(32);
  palette.forEach((c, i) => pixels.set([...c, 255], i * 4));
  return { vb: new Uint8Array(vb), idx: Uint16Array.from(I), box, near: I.length, far: 0, pixels };
}

// Swing angles about the X axis for each gait.
let gaitCache = null;
export function proceduralGait() {
  if (gaitCache) return gaitCache;
  const clips = {}, data = [];
  const make = (name, count, duration, swing, knee, bob) => {
    clips[name] = { start: data.length / (BONES * 12), count, duration };
    for (let f = 0; f < count; f++) {
      const ph = f / count * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
      const ang = new Float32Array(BONES);
      ang[14] = -s * swing; ang[18] = s * swing;
      ang[15] = Math.max(0, c) * knee + 0.05; ang[19] = Math.max(0, -c) * knee + 0.05;
      ang[7] = s * swing * 0.8; ang[11] = -s * swing * 0.8;
      ang[8] = ang[12] = -0.15 - swing * 0.9;
      ang[2] = swing * 0.15 + (name === 'idle' ? s * 0.01 : 0);
      const world = [];
      for (let b = 0; b < BONES; b++) {
        // Each bone: cumulative angle a and transformed joint position.
        const [, jy, jz] = JOINTS[b], par = PARENT[b];
        let a = ang[b], ty = jy + Math.abs(c) * bob - bob, tz = jz;
        if (par >= 0) {
          const w = world[par], [, py, pz] = JOINTS[par], dy = jy - py, dz = jz - pz, cs = Math.cos(w.a), sn = Math.sin(w.a);
          ty = w.ty + dy * cs - dz * sn; tz = w.tz + dy * sn + dz * cs; a += w.a;
        }
        world.push({ a, ty, tz });
        const cs = Math.cos(a), sn = Math.sin(a);
        data.push(1, 0, 0, 0, 0, cs, -sn, ty - (cs * jy - sn * jz), 0, sn, cs, tz - (sn * jy + cs * jz));
      }
    }
  };
  make('idle', 8, 3.2, 0, 0, 0);
  make('walk', 16, 1.07, 0.42, 0.6, 0.03);
  make('run', 16, 0.73, 0.75, 1.2, 0.06);
  return (gaitCache = { clips, anim: Float32Array.from(data), head: [0, 1.58, 0] });
}
