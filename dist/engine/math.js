// Minimal column-major matrix helpers.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const mat4 = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };

export function perspective(out, fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(fovDeg * Math.PI / 360), nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
  return out;
}
export function ortho(out, l, r, b, t, n, f) {
  out.fill(0);
  out[0] = 2 / (r - l); out[5] = 2 / (t - b); out[10] = -2 / (f - n);
  out[12] = -(r + l) / (r - l); out[13] = -(t + b) / (t - b); out[14] = -(f + n) / (f - n); out[15] = 1;
  return out;
}
export function multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b0 + a[r + 4] * b1 + a[r + 8] * b2 + a[r + 12] * b3;
  }
  return out;
}
// View matrix from an eye point and an orthonormal basis (right, up, back).
export function viewFromBasis(out, e, r, u, b) {
  out[0] = r[0]; out[4] = r[1]; out[8] = r[2]; out[12] = -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]);
  out[1] = u[0]; out[5] = u[1]; out[9] = u[2]; out[13] = -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]);
  out[2] = b[0]; out[6] = b[1]; out[10] = b[2]; out[14] = -(b[0] * e[0] + b[1] * e[1] + b[2] * e[2]);
  out[3] = out[7] = out[11] = 0; out[15] = 1;
  return out;
}
export function normalize(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Camera looking from `eye` toward `target`, with optional roll.
export function basis(eye, target, roll = 0) {
  const b = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  let r = cross([0, 1, 0], b);
  if (Math.hypot(r[0], r[2]) < 1e-6) r = [1, 0, 0];
  normalize(r);
  let u = cross(b, r);
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll);
    const r2 = [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s];
    u = [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s];
    r = r2;
  }
  return { r, u, b };
}

export function frustum(m, out = new Float32Array(24)) {
  for (let i = 0; i < 6; i++) {
    const a = i >> 1, s = i & 1 ? -1 : 1;
    const x = m[3] + s * m[a], y = m[7] + s * m[4 + a], z = m[11] + s * m[8 + a], w = m[15] + s * m[12 + a], l = Math.hypot(x, y, z) || 1;
    out[i * 4] = x / l; out[i * 4 + 1] = y / l; out[i * 4 + 2] = z / l; out[i * 4 + 3] = w / l;
  }
  return out;
}
export function boxVisible(f, b) {
  for (let i = 0; i < 24; i += 4) {
    const x = f[i] > 0 ? b[3] : b[0], y = f[i + 1] > 0 ? b[4] : b[1], z = f[i + 2] > 0 ? b[5] : b[2];
    if (f[i] * x + f[i + 1] * y + f[i + 2] * z + f[i + 3] < 0) return false;
  }
  return true;
}
export function sphereVisible(f, x, y, z, r) {
  for (let i = 0; i < 24; i += 4) if (f[i] * x + f[i + 1] * y + f[i + 2] * z + f[i + 3] < -r) return false;
  return true;
}

// Shadow camera centre snapped to whole shadow-map texels, so shadow edges
// stay put while the player moves.
export function snapToTexels(center, right, up, texel) {
  const x = center[0] * right[0] + center[1] * right[1] + center[2] * right[2];
  const y = center[0] * up[0] + center[1] * up[1] + center[2] * up[2];
  const dx = Math.round(x / texel) * texel - x, dy = Math.round(y / texel) * texel - y;
  return [center[0] + right[0] * dx + up[0] * dy, center[1] + right[1] * dx + up[1] * dy, center[2] + right[2] * dx + up[2] * dy];
}
