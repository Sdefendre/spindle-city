// Bakes the hand-authored cockpit interiors and Fall River landmarks into
// single-draw meshes. The generators in ./authored run only at bake time.
import fs from 'node:fs';
import path from 'node:path';
import * as T from 'three';
import { ROOT, emit, packer } from './lib.mjs';
import { weld, simplify, writeMesh } from './meshbake.mjs';
import { K } from '../../dist/engine/layers.js';
import { parseMapScript } from '../../dist/engine/mapcodec.js';
import { createGeo } from '../../dist/engine/geo.js';
import { addFallRiverLandmarks } from './authored/fall-river-landmarks.js';
import { makeCabinShell } from './authored/cockpit-cabin.js';
import { makeWheel } from './authored/cockpit-wheel.js';

const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => noop }) };

const srgb = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.min(1, c) ** (1 / 2.4) - 0.055);
const avgCache = new Map();
function mapAverage(map) {
  if (!map?.image?.data) return 1;
  if (!avgCache.has(map.image)) {
    const d = map.image.data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] / 255) ** 2.2;
    avgCache.set(map.image, s / (d.length / 4));
  }
  return avgCache.get(map.image);
}

function collect(root, { ratio = 1, error = 0.01, skip = () => false, cabin = false, inverse = null, part = 0 } = {}) {
  root.updateMatrixWorld(true);
  const parts = [];
  const v = new T.Vector3(), nm = new T.Matrix3(), M = new T.Matrix4(), inst = new T.Matrix4();
  const visit = (o) => {
    if (skip(o)) return;
    o.children.forEach(visit);
    if (!o.isMesh) return;
    const g = o.geometry, mat = o.material, P = g.attributes.position, N = g.attributes.normal, C = mat.vertexColors ? g.attributes.color : null;
    const count = o.isInstancedMesh ? o.count : 1;
    const pos = [], nrm = [], idx = [], cols = [];
    const avg = mapAverage(mat.map);
    const base = [mat.color.r * avg, mat.color.g * avg, mat.color.b * avg];
    let kind = K.solid;
    if (mat.map && !mat.map.image?.data) { base[0] = 0.25; base[1] = 0.08; base[2] = 0.2; }
    if (cabin) {
      const e = mat.emissive;
      if (e && mat.emissiveIntensity !== 1) { kind = K.glow; base[0] = e.r; base[1] = e.g; base[2] = e.b; }
      else if (e) { base[0] += e.r * 1.5; base[1] += e.g * 1.5; base[2] += e.b * 1.5; }
      if (kind === K.solid && mat.metalness > 0.3) kind = K.metal;
      if (kind === K.solid && mat.map?.image?.width === 1024) kind = K.paint; // wood grain in the cabin shader
    } else if (mat.metalness > 0.7) kind = K.metal;
    for (let n = 0; n < count; n++) {
      M.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(n, inst); M.multiply(inst); }
      if (inverse) M.premultiply(inverse);
      nm.getNormalMatrix(M);
      const off = pos.length / 3;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nrm.push(v.x, v.y, v.z);
        const s = C ? C.getX(i) : 1;
        cols.push(srgb(base[0] * s), srgb(base[1] * s), srgb(base[2] * s));
      }
      if (g.index) for (const i of g.index.array) idx.push(off + i); else for (let i = 0; i < P.count; i++) idx.push(off + i);
    }
    const q = cabin ? 4000 : 200;
    const w = weld(pos, nrm, null, idx, q);
    const geo = { ...simplify(w, ratio, error), kind, part };
    if (C) {
      const lookup = new Map();
      for (let i = 0; i < pos.length / 3; i++) lookup.set(`${Math.round(pos[i * 3] * q)},${Math.round(pos[i * 3 + 1] * q)},${Math.round(pos[i * 3 + 2] * q)}`, i);
      geo.cols = new Float32Array(w.pos.length);
      for (let i = 0; i < w.pos.length / 3; i++) {
        const j = lookup.get(`${Math.round(w.pos[i * 3] * q)},${Math.round(w.pos[i * 3 + 1] * q)},${Math.round(w.pos[i * 3 + 2] * q)}`) || 0;
        geo.cols.set(cols.slice(j * 3, j * 3 + 3), i * 3);
      }
    } else geo.color = base.map(srgb);
    parts.push(geo);
  };
  visit(root);
  return parts;
}

// Mirror housings and screen bezels, matching the original cabin layout.
function rounded(w, h, r, depth) {
  const s = new T.Shape();
  s.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 3 });
}
const MIRRORS = [[0.316, 0.216, -0.644, -0.24, 0.5, 0.58, 0.12, 0.036, 0.017], [-0.686, -0.106, -0.85, 0.52, 0.862, 0.262, 0.091, 0.057, 0.031], [1.406, -0.106, -0.85, -0.52, 0.138, 0.262, 0.091, 0.057, 0.031]];
const SCREENS = { y: [0.406, 0.254, 0.36, -0.295], three: [0.396, 0.247, 0.36, -0.294], x: [0.42, 0.274, 0.355, -0.294], truck: [0.455, 0.246, 0.34, -0.28] };

function extras() {
  const g = new T.Group(), frame = new T.MeshStandardMaterial({ color: 0x141719 });
  const add = (geo, x, y, z) => { const m = new T.Mesh(geo, frame); m.position.set(x, y, z); g.add(m); return m; };
  add(new T.BoxGeometry(0.032, 0.19, 0.035), 0.327, 0.29, -0.705).rotation.x = 0.25;
  for (const [x, y, z, yaw, , , w, h, r] of MIRRORS) {
    const d = w < 0.1 ? 0.046 : 0.018;
    const m = add(rounded(w + 0.008, h + 0.008, r, d).translate(0, 0, -d - 0.002), x, y, z); m.rotation.y = yaw;
  }
  for (const s of [-1, 1]) add(new T.CylinderGeometry(0.014, 0.024, 0.136, 6), 0.36 + s * 0.969, -0.184, -0.878).rotation.z = -s * 1.09;
  return g;
}
function bezels(id) {
  const [w, h, x, y] = SCREENS[id] || [0.284, 0.174, 0.34, -0.32];
  const g = new T.Group(), mat = new T.MeshStandardMaterial({ color: 0x242629 });
  const screens = [{ w, h, x, y, z: -0.71, rx: -0.085, ry: -0.073 }];
  if (id === 'x' || !SCREENS[id]) screens.push({ w: 0.31, h: 0.12, x: -0.136, y: -0.225, z: -0.756, rx: -0.045, ry: 0 });
  for (const s of screens) {
    const m = new T.Mesh(rounded(s.w / 2 + 0.009, s.h / 2 + 0.009, 0.02, 0.014).translate(0, 0, -0.016), mat);
    m.position.set(s.x, s.y, s.z); m.rotation.set(s.rx, s.ry, 0); g.add(m);
  }
  const arm = new T.Mesh(new T.BoxGeometry(0.045, 0.038, 0.108), mat); arm.position.set(x, y - 0.085, -0.766); g.add(arm);
  return { g, screens };
}

export function bakeAuthored() {
  // Landmarks.
  const geo = createGeo(parseMapScript(fs.readFileSync(path.join(ROOT, 'dist/assets/city-map.js'), 'utf8')));
  const { objects } = addFallRiverLandmarks(new T.Scene(), geo);
  let pk = packer();
  const marks = objects.map((o, i) => writeMesh(pk, 'm' + i, collect(o, { ratio: 0.6, error: 0.01 })));
  console.log(' landmarks', marks.map((m) => m.tris));
  emit('landmarks', pk.finish({ meshes: marks }));

  // Shared cabin shell.
  const holder = new T.Group(), shell = makeCabinShell(holder, { model: 'y' });
  const opt = { ratio: 0.3, error: 0.004, cabin: true };
  pk = packer();
  const isVariant = (o) => o.name.startsWith('cabin-');
  const body = writeMesh(pk, 'shell', [...collect(holder, { ...opt, skip: isVariant }), ...collect(extras(), { cabin: true })]);
  console.log(' shell', body.tris);
  emit('cabin', pk.finish({ shell: body, mirrors: MIRRORS }));

  for (const id of ['y', 'three', 'x', 'truck', 'compact', 'pickup', 'van', 'coupe']) {
    shell.update(id);
    const variant = shell.root.children.find(isVariant);
    const wheel = makeWheel(id).root;
    wheel.updateMatrixWorld(true);
    const steering = wheel.children.find((c) => c.isGroup);
    const inverse = new T.Matrix4().copy(wheel.matrixWorld).invert();
    const { g, screens } = bezels(id);
    const parts = [
      ...collect(variant, { ...opt, ratio: 0.5 }), ...collect(g, { cabin: true }),
      ...collect(wheel, { ...opt, skip: (o) => o === steering }),
      ...collect(steering, { ...opt, ratio: 0.35, inverse, part: 1 }),
    ];
    pk = packer();
    const mesh = writeMesh(pk, 'trim', parts);
    console.log(' cabin', id, mesh.tris);
    emit('cabin-' + id, pk.finish({ mesh, screens, wheel: [...wheel.position.toArray(), wheel.rotation.x], tint: shell.tint }));
  }
}
