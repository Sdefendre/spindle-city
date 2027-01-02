// Bakes EV and traffic models into compact single-draw meshes with LODs.
import path from 'node:path';
import sharp from 'sharp';
import { SRC, emit, packer, readGlb } from './lib.mjs';
import { weld, simplify, writeMesh } from './meshbake.mjs';
import { K } from '../../dist/engine/layers.js';

const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const REAR = { y: -1.38, three: -1.35, x: -1.305, truck: -1.58 };

function bounds(pos) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k], pos[i]); b[k + 3] = Math.max(b[k + 3], pos[i]); }
  return b;
}

function bakeEV(id) {
  const glb = readGlb(path.join(SRC, 'models/ev', id + '.glb'));
  const truck = id === 'truck';
  const finish = {
    paint: [[255, 255, 255], K.paint, 0.4], tail: [hex(0x910518), K.tail, 0.12], head: [hex(0xcae0ea), K.head, 0.15],
    glass: [hex(0x0b1620), K.glass, 0.4], trim: [hex(0x161b21), K.solid, 0.15], chrome: [hex(0xaab5bc), K.metal, 0.12],
    rim: [hex(truck ? 0x313940 : 0x9099a3), K.metal, 0.12], hub: [hex(0x24282f), K.solid, 0.2], tire: [hex(0x121416), K.solid, 0.12],
  };
  const src = {};
  for (const node of glb.json.nodes) {
    const prim = glb.json.meshes[node.mesh].primitives[0];
    src[node.name] = weld(glb.accessor(prim.attributes.POSITION), glb.accessor(prim.attributes.NORMAL), null, Uint32Array.from(glb.accessor(prim.indices)));
  }
  const tb = bounds(src.tire.pos);
  const c = [(tb[0] + tb[3]) / 2, (tb[1] + tb[4]) / 2, (tb[2] + tb[5]) / 2], r = (tb[4] - tb[1]) / 2, zs = 2 * r / (tb[5] - tb[2]);
  const parts = [];
  for (const [name, g] of Object.entries(src)) {
    const [color, kind, ratio] = finish[name];
    const smooth = name === 'paint' || name === 'glass';
    const s = { ...simplify(g, truck ? Math.min(1, ratio * 2) : ratio, smooth ? 0.004 : 0.05, smooth ? [] : ['Permissive', 'Prune']), color, kind };
    if (!['tire', 'rim', 'hub'].includes(name)) { parts.push(s); continue; }
    // Wheels are placed in the mesh; `part` tells the shader which hub to spin.
    let w = 1;
    for (const side of [-1, 1]) for (const z of [REAR[id], c[2]]) {
      const pos = s.pos.slice(), nrm = s.nrm.slice();
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] = (pos[i] - c[0]) * side + side * c[0]; pos[i + 1] = pos[i + 1] - c[1] + r; pos[i + 2] = (pos[i + 2] - c[2]) * zs + z;
        nrm[i] *= side;
      }
      parts.push({ ...s, pos, nrm, part: w++ });
    }
  }
  const pk = packer();
  const mesh = writeMesh(pk, 'body', parts);
  console.log(' ev', id, mesh.tris);
  emit('ev-' + id, pk.finish({ mesh, hubs: [c[0], r, c[2], REAR[id]] }));
}

export const TRAFFIC = [
  ['blue-hatchback-car', 1.84, 1.48], ['silver-sedan-car', 1.88, 1.43],
  ['blue-pickup-truck', 2, 1.82], ['single-cab-pickup-truck', 1.94, 1.72],
  ['plumber-work-van', 2, 2.24], ['compact-cargo-van', 1.93, 1.96],
  ['red-sports-car', 1.99, 1.27], ['blue-sports-car', 1.96, 1.31],
];

async function bakeTraffic() {
  const pk = packer(), T = 320, tiles = [], models = [];
  for (const [i, [name, w, h]] of TRAFFIC.entries()) {
    const glb = readGlb(path.join(SRC, 'models/traffic', name + '.glb'));
    const prim = glb.json.meshes[0].primitives[0];
    const pos = glb.accessor(prim.attributes.POSITION), nrm = glb.accessor(prim.attributes.NORMAL), uv = glb.accessor(prim.attributes.TEXCOORD_0);
    const b = bounds(pos), sx = w / (b[3] - b[0]), sy = h / (b[4] - b[1]), sz = 4.32 / (b[5] - b[2]);
    for (let k = 0; k < pos.length; k += 3) {
      pos[k] = (pos[k] - (b[0] + b[3]) / 2) * sx; pos[k + 1] = (pos[k + 1] - b[1]) * sy; pos[k + 2] = (pos[k + 2] - (b[2] + b[5]) / 2) * sz;
      nrm[k] /= sx; nrm[k + 1] /= sy; nrm[k + 2] /= sz;
    }
    const ox = i % 4, oy = i >> 2;
    for (let k = 0; k < uv.length; k += 2) {
      uv[k] = (ox + Math.min(0.998, Math.max(0.002, uv[k]))) / 4;
      uv[k + 1] = (oy + Math.min(0.998, Math.max(0.002, uv[k + 1]))) / 2;
    }
    tiles.push({ input: await sharp(glb.image(0)).resize(T, T).toBuffer(), left: ox * T, top: oy * T });
    const g = weld(pos, nrm, uv, Uint32Array.from(glb.accessor(prim.indices)));
    const near = writeMesh(pk, 'n' + i, [simplify(g, 0.3, 0.03, ['Permissive'])], { uv: true });
    const far = writeMesh(pk, 'f' + i, [simplify(g, 0.08, 0.08, ['Permissive', 'Prune'])], { uv: true });
    console.log(' traffic', name, near.tris, far.tris);
    models.push({ name, near, far });
  }
  pk.add('atlas', await sharp({ create: { width: T * 4, height: T * 2, channels: 3, background: '#444' } }).composite(tiles).webp({ quality: 65 }).toBuffer());
  emit('traffic', pk.finish({ models }));
}

export async function bakeVehicles() {
  for (const id of Object.keys(REAR)) bakeEV(id);
  await bakeTraffic();
}
