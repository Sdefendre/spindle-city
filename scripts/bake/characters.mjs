// Bakes rigged characters into one mesh, one texture atlas and a table of
// pre-multiplied skinning matrices over a reduced 22-bone skeleton.
import path from 'node:path';
import sharp from 'sharp';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { SRC, emit, packer, readGlb } from './lib.mjs';
await MeshoptSimplifier.ready;

const CHARS = [
  ['player', 'fall-river-player.glb', 1.8, 7000, 1024],
  ['womanCasual', 'npcs/npc_woman_casual.glb', 1.68, 5000, 1024],
  ['manWorkwear', 'npcs/npc_man_workwear.glb', 1.8, 5000, 1024],
  ['manJacket', 'npcs/npc_man_jacket.glb', 1.74, 5000, 1024],
  ['hiker', 'npcs/hiker.glb', 1.75, 4000, 512],
  ['dogWalker', 'npcs/dog-walker.glb', 1.83, 4000, 512],
  ['roadWorker', 'npcs/road-worker.glb', 1.87, 4000, 512],
  ['casualWalker', 'npcs/casual-walker.glb', 1.82, 4000, 512],
];

// Canonical bone order shared by every character.
const MIXAMO = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const TEVY = ['hips', 'spine', 'spine1', 'chest', 'neck', 'head', 'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L', 'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R', 'thigh_L', 'calf_L', 'foot_L', 'toe_L', 'thigh_R', 'calf_R', 'foot_R', 'toe_R'];
const NB = MIXAMO.length;

// Mouth seams used by the original lip-sync, in source model units.
const MOUTH = { womanCasual: [1.397, 0.136, 0.011], manJacket: [1.556, 0.152, 0.012], manWorkwear: [1.782, 0.172, 0.013] };

const lin2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const s2lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

async function loadImage(buf, size, factor) {
  const { data } = await sharp(buf).resize(size, size, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const img = { size, d: Float32Array.from(data) };
  if (factor && (factor[0] < 0.999 || factor[1] < 0.999 || factor[2] < 0.999)) {
    const lut = [0, 1, 2].map((k) => Float32Array.from({ length: 256 }, (_, i) => lin2s(s2lin(i / 255) * factor[k]) * 255));
    for (let i = 0; i < img.d.length; i += 4) for (let k = 0; k < 3; k++) img.d[i + k] = lut[k][data[i + k]];
  }
  return img;
}
const texel = (img, u, v) => {
  const x = Math.min(img.size - 1, Math.max(0, Math.floor(u * img.size))), y = Math.min(img.size - 1, Math.max(0, Math.floor(v * img.size)));
  return (y * img.size + x) * 4;
};

// Visit texels covered by a triangle in UV space.
function raster(img, g, fn) {
  const S = img.size;
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, c] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]];
    const ax = g.uv[a * 2] * S, ay = g.uv[a * 2 + 1] * S, bx = g.uv[b * 2] * S, by = g.uv[b * 2 + 1] * S, cx = g.uv[c * 2] * S, cy = g.uv[c * 2 + 1] * S;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w0 = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / den, w1 = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / den, w2 = 1 - w0 - w1;
      if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
      fn(x, y, [0, 1, 2].map((k) => g.pos[a * 3 + k] * w0 + g.pos[b * 3 + k] * w1 + g.pos[c * 3 + k] * w2));
    }
  }
}

// Paint overlay geometry (stubble, brows, beard cards) into the skin texture.
function project(skin, decal, radius, strength) {
  const cell = radius, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const g = decal.g;
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, c] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]];
    const len = Math.hypot(g.pos[a * 3] - g.pos[b * 3], g.pos[a * 3 + 1] - g.pos[b * 3 + 1], g.pos[a * 3 + 2] - g.pos[b * 3 + 2]);
    const n = Math.max(2, Math.min(40, Math.ceil(len / (radius * 0.35))));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const w1 = i / n, w2 = j / n, w0 = 1 - w1 - w2;
      const u = g.uv[a * 2] * w0 + g.uv[b * 2] * w1 + g.uv[c * 2] * w2, v = g.uv[a * 2 + 1] * w0 + g.uv[b * 2 + 1] * w1 + g.uv[c * 2 + 1] * w2;
      const o = texel(decal.img, u, v), al = decal.img.d[o + 3] / 255;
      const p = [0, 1, 2].map((k) => g.pos[a * 3 + k] * w0 + g.pos[b * 3 + k] * w1 + g.pos[c * 3 + k] * w2);
      if (al < 0.02 && strength.dense) continue;
      if (al >= 0.02) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      const kk = key(...p);
      let list = grid.get(kk); if (!list) grid.set(kk, (list = []));
      if (list.length < 600) list.push([p[0], p[1], p[2], decal.img.d[o], decal.img.d[o + 1], decal.img.d[o + 2], al]);
    }
  }
  raster(skin.img, skin.g, (x, y, p) => {
    if (p[0] < lo[0] - radius || p[0] > hi[0] + radius || p[1] < lo[1] - radius || p[1] > hi[1] + radius || p[2] < lo[2] - radius || p[2] > hi[2] + radius) return;
    let r = 0, gg = 0, bb = 0, wsum = 0, acc = 0, cover = 0;
    const ci = p.map((v) => Math.floor(v / cell));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const list = grid.get(`${ci[0] + i},${ci[1] + j},${ci[2] + k}`);
      if (!list) continue;
      for (const s of list) {
        const d = Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]);
        if (d > radius) continue;
        const f = (1 - d / radius) ** 2, w = f * s[6];
        r += s[3] * w; gg += s[4] * w; bb += s[5] * w; wsum += w; cover += f;
      }
    }
    if (wsum < 1e-4) return;
    acc = strength.dense ? Math.min(1, wsum * strength.dense) : wsum / Math.max(cover, 0.6);
    const a = Math.min(1, acc * strength.k);
    const o = (y * skin.img.size + x) * 4, d = skin.img.d;
    d[o] += (r / wsum - d[o]) * a; d[o + 1] += (gg / wsum - d[o + 1]) * a; d[o + 2] += (bb / wsum - d[o + 2]) * a;
  });
}

async function loadRig(glb) {
  // Strip materials so GLTFLoader needs no image decoding in Node.
  const json = structuredClone(glb.json);
  for (const m of json.meshes) for (const p of m.primitives) delete p.material;
  delete json.materials; delete json.textures; delete json.images; delete json.extensionsUsed; delete json.extensionsRequired;
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const bin = glb.buffer.subarray(20 + glb.buffer.readUInt32LE(12));
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + bin.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const all = Buffer.concat([head, js, bin]);
  return new GLTFLoader().parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '');
}

function filterTris(g, keep) {
  const out = [];
  for (let t = 0; t < g.idx.length; t += 3) if (keep(g.idx[t], g.idx[t + 1], g.idx[t + 2])) out.push(g.idx[t], g.idx[t + 1], g.idx[t + 2]);
  g.idx = Uint32Array.from(out);
}

function reduce(g, target, error, flags = ['Permissive']) {
  if (g.idx.length / 3 <= target) return g.idx;
  const n = g.pos.length / 3, attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { attr.set(g.nrm.subarray(i * 3, i * 3 + 3), i * 5); attr.set(g.uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  return MeshoptSimplifier.simplifyWithAttributes(g.idx, g.pos, 3, attr, 5, [0.3, 0.3, 0.3, 2, 2], null, Math.floor(target) * 3, error, flags)[0];
}

async function bakeCharacter([id, file, height, budget, A]) {
  const glb = readGlb(path.join(SRC, 'models', file));
  const rig = await loadRig(glb);
  let skinned; rig.scene.traverse((o) => { if (o.isSkinnedMesh && !skinned) skinned = o; });
  rig.scene.updateMatrixWorld(true);

  // Same fit as the original loader: scale the bind-pose bounds to `height`.
  const box = new T.Box3().setFromObject(rig.scene);
  const scale = height / (box.max.y - box.min.y);
  const fit = new T.Matrix4().makeScale(scale, scale, scale).setPosition(0, -box.min.y * scale, 0);

  const bones = skinned.skeleton.bones;
  const names = bones.some((b) => b.name === 'Hips') ? MIXAMO : TEVY;
  const canon = bones.map((b) => { for (let o = b; o; o = o.parent) { const i = names.indexOf(o.name); if (i >= 0) return i; } return 0; });
  const slot = names.map((n) => { const i = bones.findIndex((b) => b.name === n); if (i < 0) throw Error('missing bone ' + n); return i; });

  // Geometry in bind space (the space inverse bind matrices expect).
  const bind = skinned.bindMatrix, nbind = new T.Matrix3().getNormalMatrix(bind);
  const parts = [];
  for (const prim of glb.json.meshes[0].primitives) {
    const mat = glb.json.materials[prim.material];
    const g = { pos: glb.accessor(prim.attributes.POSITION), nrm: glb.accessor(prim.attributes.NORMAL), uv: glb.accessor(prim.attributes.TEXCOORD_0), j: glb.accessor(prim.attributes.JOINTS_0), w: glb.accessor(prim.attributes.WEIGHTS_0), idx: Uint32Array.from(glb.accessor(prim.indices)) };
    const pbr = mat.pbrMetallicRoughness || {};
    parts.push({ name: mat.name, g, mat, factor: pbr.baseColorFactor || [1, 1, 1, 1], tex: pbr.baseColorTexture?.index, raw: g.pos.slice() });
  }
  const by = (n) => parts.find((p) => p.name === n);
  const skin = by('Skin');
  let kept;
  const AH = A;
  if (skin) {
    if (id === 'womanCasual') {
      const cov = (i) => { const [x, y, z] = skin.g.pos.subarray(i * 3, i * 3 + 3); return Math.abs(x) < 0.19 && y > 0.82 && y < 1.27 && z > -0.075 && z < 0.15; };
      filterTris(skin.g, (a, b, c) => !(cov(a) && cov(b) && cov(c)));
    }
    // Work on the skin at 1024 so projected brows and stubble stay crisp.
    skin.img = await loadImage(glb.image(skin.tex), 1024, skin.factor);
    for (const [n, r, s] of [['Skin details', 0.004, { k: 1 }], ['Beard', 0.007, { k: 0.6, dense: 0.012 }]]) {
      const d = by(n);
      if (!d) continue;
      d.img = await loadImage(glb.image(d.tex), 512, n === 'Beard' ? d.factor.map((f) => f * 0.25) : d.factor);
      project(skin, d, r, s);
    }
    // The face island of the MakeHuman layout gets its own, sharper tile.
    const FACE = [0.62, 0.17, 1.0, 0.75];
    const inFace = (i) => { const u = skin.g.uv[i * 2], v = skin.g.uv[i * 2 + 1]; return u >= FACE[0] && v >= FACE[1] && v <= FACE[3]; };
    const face = { ...skin, name: 'Face', g: { ...skin.g }, crop: FACE };
    filterTris(face.g, (a, b, c) => inFace(a) && inFace(b) && inFace(c));
    filterTris(skin.g, (a, b, c) => !(inFace(a) && inFace(b) && inFace(c)));
    const hair = by('Hair');
    const layout = hair
      ? { Outfit: [0, 0, 576, 576], Face: [576, 0, 448, 640], Skin: [0, 576, 448, 448], Hair: [448, 640, 384, 384], Shoes: [832, 640, 192, 160], Eyes: [832, 800, 128, 128], Eyebrows: [832, 928, 192, 96], Gold: [960, 800, 32, 32] }
      : { Outfit: [0, 0, 576, 576], Face: [576, 0, 448, 640], Skin: [0, 576, 448, 448], Shoes: [448, 640, 320, 320], Eyes: [768, 640, 192, 192], Eyebrows: [768, 832, 256, 128], Gold: [960, 960, 32, 32] };
    kept = [...parts.filter((p) => layout[p.name]), face];
    for (const p of kept) {
      p.rect = layout[p.name];
      p.crop ||= p.name === 'Eyebrows' ? [0, 0.28, 1, 0.94] : [0, 0, 1, 1];
      if (!p.img) {
        if (p.tex !== undefined) p.img = await loadImage(glb.image(p.tex), p.name === 'Eyebrows' ? 512 : Math.max(p.rect[2], p.rect[3]), p.factor);
        else p.img = { size: 4, d: Float32Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 255 : lin2s(p.factor[i % 4]) * 255)) };
        // Reshape thin brow strands so they survive alpha testing.
        if (p.name === 'Eyebrows') for (let i = 0; i < p.img.d.length; i += 4) {
          p.img.d[i + 3] = Math.min(255, Math.max(0, (p.img.d[i + 3] - 40) * 1.8));
          for (let k = 0; k < 3; k++) p.img.d[i + k] = Math.max(p.img.d[i + k], 52 - k * 10);
        }
      }
    }
    const eyes = by('Eyes');
    filterTris(eyes.g, (a, b, c) => { const u = (eyes.g.uv[a * 2] + eyes.g.uv[b * 2] + eyes.g.uv[c * 2]) / 3, v = (eyes.g.uv[a * 2 + 1] + eyes.g.uv[b * 2 + 1] + eyes.g.uv[c * 2 + 1]) / 3; return eyes.img.d[texel(eyes.img, u, v) + 3] > 127; });
  } else {
    kept = parts;
    kept[0].rect = [0, 0, A, A]; kept[0].crop = [0, 0, 1, 1];
    kept[0].img = await loadImage(glb.image(kept[0].tex), A, kept[0].factor);
  }
  const atlas = Buffer.alloc(A * AH * 4);
  for (let i = 0; i < atlas.length; i += 4) { atlas[i] = 90; atlas[i + 1] = 80; atlas[i + 2] = 70; atlas[i + 3] = 255; }
  let hasAlpha = false;
  for (const p of kept) {
    const [ox, oy, w, h] = p.rect, cut = p.name === 'Hair' || p.name === 'Eyebrows', S = p.img.size;
    hasAlpha ||= cut;
    const left = Math.floor(p.crop[0] * S), top = Math.floor(p.crop[1] * S);
    const cw = Math.min(S - left, Math.ceil((p.crop[2] - p.crop[0]) * S)), ch = Math.min(S - top, Math.ceil((p.crop[3] - p.crop[1]) * S));
    p.crop = [left / S, top / S, (left + cw) / S, (top + ch) / S];
    const raw = Buffer.from(Uint8ClampedArray.from(p.img.d).buffer);
    if (!cut) for (let i = 3; i < raw.length; i += 4) raw[i] = 255;
    const tile = await sharp(raw, { raw: { width: S, height: S, channels: 4 } }).extract({ left, top, width: cw, height: ch }).resize(w, h, { fit: 'fill' }).raw().toBuffer();
    for (let y = 0; y < h; y++) tile.copy(atlas, ((oy + y) * A + ox) * 4, y * w * 4, (y + 1) * w * 4);
  }

  // Merge geometry.
  const total = kept.reduce((n, p) => n + p.g.idx.length / 3, 0);
  const P = [], N = [], U = [], J = [], W = [], M = [], near = [], far = [];
  const v = new T.Vector3();
  const mouth = MOUTH[id];
  const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  for (const p of kept) {
    const g = p.g, share = g.idx.length / 3 / total;
    const small = p.name === 'Eyes' || p.name === 'Gold' || p.name === 'Eyebrows';
    const tris = g.idx.length / 3;
    const hi = small ? (tris > 500 ? reduce(g, 300, 0.05) : g.idx)
      : p.name === 'Face' ? reduce(g, 2400, 0.01, ['LockBorder'])
      : p.name === 'Skin' ? reduce(g, Math.max(2200, budget * share), 0.02, ['LockBorder'])
      : reduce(g, Math.max(Math.min(tris, 1500), budget * share), 0.02);
    const lo = small ? new Uint32Array() : reduce(g, Math.max(60, 800 * share), 0.1);
    const remap = new Map();
    const use = (i) => {
      let k = remap.get(i);
      if (k !== undefined) return k;
      k = P.length / 3; remap.set(i, k);
      v.fromArray(g.pos, i * 3).applyMatrix4(bind); P.push(v.x, v.y, v.z);
      v.fromArray(g.nrm, i * 3).applyMatrix3(nbind).normalize(); N.push(v.x, v.y, v.z);
      const [ox, oy, w, h] = p.rect, inset = (t, s) => Math.min(s - 1, Math.max(1, t * s));
      U.push((ox + inset((g.uv[i * 2] - p.crop[0]) / (p.crop[2] - p.crop[0]), w)) / A, (oy + inset((g.uv[i * 2 + 1] - p.crop[1]) / (p.crop[3] - p.crop[1]), h)) / AH);
      const acc = new Map();
      for (let c = 0; c < 4; c++) { const b = canon[g.j[i * 4 + c]]; acc.set(b, (acc.get(b) || 0) + g.w[i * 4 + c]); }
      const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((n, e) => n + e[1], 0) || 1;
      const ws = [0, 1, 2, 3].map((c) => (top[c] ? Math.round(top[c][1] / sum * 255) : 0));
      ws[0] += 255 - ws.reduce((a, b) => a + b, 0);
      for (let c = 0; c < 4; c++) { J.push(top[c] ? top[c][0] : 0); W.push(ws[c]); }
      let mw = 0;
      if (mouth && (p.name === 'Skin' || p.name === 'Face')) {
        const x = Math.abs(p.raw[i * 3]), y = p.raw[i * 3 + 1] - mouth[0], z = p.raw[i * 3 + 2] - mouth[1];
        if (x <= 0.052 && y <= 0.008 && y >= -0.07 && z >= -0.052) mw = (1 - ramp(y, -0.004, 0.003)) * (1 - ramp(x, 0.008, 0.052)) * ramp(y, -0.07, -0.034) * ramp(z, -0.052, -0.012);
      }
      M.push(Math.round(mw * 127));
      return k;
    };
    for (const i of hi) near.push(use(i));
    for (const i of lo) far.push(use(i));
  }

  // Skinning matrices per frame.
  const mixer = new T.AnimationMixer(rig.scene);
  const clips = {}, frames = [];
  const m4 = new T.Matrix4();
  let headPivot = null;
  for (const [name, fps] of [['idle', 8], ['walk', 24], ['run', 24]]) {
    const clip = rig.animations.find((c) => c.name.toLowerCase() === name);
    if (!clip) continue;
    mixer.stopAllAction();
    const action = mixer.clipAction(clip); action.reset().play();
    const count = Math.max(2, Math.round(clip.duration * fps));
    clips[name] = { start: frames.length / (NB * 12), count, duration: +clip.duration.toFixed(4) };
    for (let f = 0; f < count; f++) {
      mixer.setTime(f / count * clip.duration);
      rig.scene.updateMatrixWorld(true);
      for (let b = 0; b < NB; b++) {
        const s = slot[b];
        m4.multiplyMatrices(bones[s].matrixWorld, skinned.skeleton.boneInverses[s]).premultiply(fit);
        const e = m4.elements;
        frames.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
      }
      if (!headPivot) headPivot = new T.Vector3().setFromMatrixPosition(bones[slot[5]].matrixWorld).applyMatrix4(fit).toArray();
    }
  }

  const nv = P.length / 3, bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  P.forEach((x, i) => { bb[i % 3] = Math.min(bb[i % 3], x); bb[i % 3 + 3] = Math.max(bb[i % 3 + 3], x); });
  // Interleaved: pos u16x4 | nrm i8x4 (w = mouth weight) | uv u16x2 | joints u8x4 | weights u8x4 = 24 bytes.
  const vb = new ArrayBuffer(nv * 24), u16 = new Uint16Array(vb), i8 = new Int8Array(vb), u8 = new Uint8Array(vb);
  for (let i = 0; i < nv; i++) {
    for (let k = 0; k < 3; k++) { u16[i * 12 + k] = Math.round((P[i * 3 + k] - bb[k]) / (bb[k + 3] - bb[k]) * 65535); i8[i * 24 + 8 + k] = Math.round(N[i * 3 + k] * 127); }
    i8[i * 24 + 11] = M[i];
    u16[i * 12 + 6] = Math.round(U[i * 2] * 65535); u16[i * 12 + 7] = Math.round(U[i * 2 + 1] * 65535);
    for (let k = 0; k < 4; k++) { u8[i * 24 + 16 + k] = J[i * 4 + k]; u8[i * 24 + 20 + k] = W[i * 4 + k]; }
  }
  const range = 4;
  const anim = Int16Array.from(frames, (x) => Math.round(Math.max(-1, Math.min(1, x / range)) * 32767));
  const pk = packer();
  pk.add('vb', new Uint8Array(vb)); pk.add('idx', Uint16Array.from([...near, ...far])); pk.add('anim', anim);
  let img = sharp(atlas, { raw: { width: A, height: AH, channels: 4 } });
  if (!hasAlpha) img = img.removeAlpha();
  pk.add('tex', await img.webp({ quality: 75, alphaQuality: 80 }).toBuffer());
  console.log(' char', id, near.length / 3, far.length / 3, 'scale', scale.toFixed(3));
  emit('char-' + id, pk.finish({ box: bb, near: near.length, far: far.length, clips, bones: NB, range, alpha: hasAlpha, head: headPivot, drop: mouth ? mouth[2] : 0, height }));
}

export async function bakeCharacters() {
  for (const c of CHARS) if (!process.env.ONLY || process.env.ONLY === c[0]) await bakeCharacter(c);
}
