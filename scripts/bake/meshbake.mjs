import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;

// A soup of triangles for one material: {pos, nrm, uv?, idx, color:[r,g,b], kind, part}
export function weld(pos, nrm, uv, idx, q = 2000) {
  const map = new Map(), P = [], Nn = [], U = [], remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    let key = `${Math.round(pos[i * 3] * q)},${Math.round(pos[i * 3 + 1] * q)},${Math.round(pos[i * 3 + 2] * q)},${Math.round(nrm[i * 3] * 8)},${Math.round(nrm[i * 3 + 1] * 8)},${Math.round(nrm[i * 3 + 2] * 8)}`;
    if (uv) key += `,${Math.round(uv[i * 2] * 2048)},${Math.round(uv[i * 2 + 1] * 2048)}`;
    let j = map.get(key);
    if (j === undefined) {
      j = P.length / 3; map.set(key, j);
      P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); Nn.push(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
      if (uv) U.push(uv[i * 2], uv[i * 2 + 1]);
    }
    remap[i] = j;
  }
  const src = idx || Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const out = [];
  for (let i = 0; i < src.length; i += 3) {
    const a = remap[src[i]], b = remap[src[i + 1]], c = remap[src[i + 2]];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return { pos: Float32Array.from(P), nrm: Float32Array.from(Nn), uv: uv ? Float32Array.from(U) : null, idx: Uint32Array.from(out) };
}

export function simplify(g, ratio, error = 0.01, flags = []) {
  const target = Math.max(3, Math.floor(g.idx.length * ratio / 3) * 3);
  if (ratio >= 1 || g.idx.length < 60) return g;
  const n = g.pos.length / 3, stride = g.uv ? 5 : 3, attr = new Float32Array(n * stride);
  for (let i = 0; i < n; i++) {
    attr.set(g.nrm.subarray(i * 3, i * 3 + 3), i * stride);
    if (g.uv) attr.set(g.uv.subarray(i * 2, i * 2 + 2), i * stride + 3);
  }
  const w = g.uv ? [0.3, 0.3, 0.3, 1, 1] : [0.4, 0.4, 0.4];
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(g.idx, g.pos, 3, attr, stride, w, null, target, error, flags);
  return { ...g, idx };
}

// Merge parts and write quantized views. `col` may be per-vertex via part.cols.
export function writeMesh(pk, name, parts, { uv = false } = {}) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const P = [], N = [], C = [], U = [], I = [];
  for (const g of parts) {
    const remap = new Map();
    for (const i of g.idx) {
      let j = remap.get(i);
      if (j === undefined) {
        j = P.length / 3; remap.set(i, j);
        for (let k = 0; k < 3; k++) { const v = g.pos[i * 3 + k]; P.push(v); box[k] = Math.min(box[k], v); box[k + 3] = Math.max(box[k + 3], v); }
        N.push(g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2], g.part || 0);
        const c = g.cols ? [g.cols[i * 3], g.cols[i * 3 + 1], g.cols[i * 3 + 2]] : g.color || [255, 255, 255];
        C.push(c[0], c[1], c[2], g.kind || 0);
        if (uv) U.push(g.uv ? g.uv[i * 2] : 0, g.uv ? g.uv[i * 2 + 1] : 0);
      }
      I.push(j);
    }
  }
  const n = P.length / 3;
  if (n > 65535) throw Error(name + ' has too many vertices: ' + n);
  const pos = new Uint16Array(n * 3), nrm = new Int8Array(n * 4);
  for (let i = 0; i < n * 3; i++) { const k = i % 3; pos[i] = Math.round((P[i] - box[k]) / ((box[k + 3] - box[k]) || 1) * 65535); }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(N[i * 4], N[i * 4 + 1], N[i * 4 + 2]) || 1;
    for (let k = 0; k < 3; k++) nrm[i * 4 + k] = Math.round(N[i * 4 + k] / l * 127);
    nrm[i * 4 + 3] = N[i * 4 + 3];
  }
  pk.add(name + '.pos', pos); pk.add(name + '.nrm', nrm);
  pk.add(name + '.col', Uint8Array.from(C, (v) => Math.max(0, Math.min(255, Math.round(v)))));
  if (uv) pk.add(name + '.uv', Uint16Array.from(U, (v) => Math.max(0, Math.min(65535, Math.round(v * 65535)))));
  pk.add(name + '.idx', Uint16Array.from(I));
  return { box: box.map((v) => +v.toFixed(4)), tris: I.length / 3 };
}
