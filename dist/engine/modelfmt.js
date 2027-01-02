// Expands quantized baked meshes into the engine's 28-byte vertex layout.
import { STRIDE } from './mesh.js';

// Baked layout per mesh: pos u16x3 (quantized in `box`), nrm i8x4 (w = part),
// col u8x4 (a = kind), optional uv u16x2, idx u16.
export function expandMesh(views, name, info) {
  const pos = views[name + '.pos'], nrm = views[name + '.nrm'], col = views[name + '.col'], uv = views[name + '.uv'], idx = views[name + '.idx'];
  const n = pos.length / 3, buf = new ArrayBuffer(n * STRIDE);
  const f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
  const [x0, y0, z0, x1, y1, z1] = info.box;
  const sx = (x1 - x0) / 65535, sy = (y1 - y0) / 65535, sz = (z1 - z0) / 65535;
  for (let i = 0; i < n; i++) {
    const o = i * 7, b = i * STRIDE;
    f[o] = x0 + pos[i * 3] * sx; f[o + 1] = y0 + pos[i * 3 + 1] * sy; f[o + 2] = z0 + pos[i * 3 + 2] * sz;
    if (uv) { f[o + 3] = uv[i * 2] / 65535; f[o + 4] = uv[i * 2 + 1] / 65535; }
    i8[b + 20] = nrm[i * 4]; i8[b + 21] = nrm[i * 4 + 1]; i8[b + 22] = nrm[i * 4 + 2]; u8[b + 23] = nrm[i * 4 + 3] & 255;
    u8[b + 24] = col[i * 4]; u8[b + 25] = col[i * 4 + 1]; u8[b + 26] = col[i * 4 + 2]; u8[b + 27] = col[i * 4 + 3];
  }
  return { vertices: buf, index: idx, box: info.box };
}
