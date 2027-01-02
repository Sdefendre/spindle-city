// Forward WebGL2 renderer. Static city chunks, instanced props and vehicles,
// skinned characters, a cached texel-snapped sun shadow map and a light post pass.
import { program, buffer, uploadMesh, freeMesh, texture } from './gl.js';
import { SHADERS, SKY_GRID } from './shaders.js';
import { LAYER_COUNT, L, GROUND, CHUNK } from './layers.js';
import { mat4, perspective, ortho, multiply, viewFromBasis, basis, frustum, boxVisible, sphereVisible, snapToTexels, cross, normalize } from './math.js';
import { propModels } from './models.js';

const INST = 12; // floats per instance
const FX = 12;

export const TIERS = {
  high: { samples: 4, shadow: 2048, detail: 260, props: 420, small: 160, wires: 260, rain: 2400, mirror: 0.15, soft: true },
  balanced: { samples: 2, shadow: 1536, detail: 180, props: 300, small: 110, wires: 180, rain: 1200, mirror: 0.3, soft: false },
  mobile: { samples: 2, shadow: 1024, detail: 120, props: 200, small: 70, wires: 0, rain: 600, mirror: 0.6, soft: false },
};
const SMALL = new Set(['bench', 'bin', 'hydrant', 'stop']);
const SHADOW_RANGE = 80;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw Error('WebGL 2 unavailable');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  // `?fullfx` forces the hardware path, for testing it on software GPUs.
  const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu) && !/[?&]fullfx\b/.test(location.search);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');

  let tier = TIERS.high, opts = { tier: 'high', ratio: 1, far: 900, shadows: true, post: true };
  let width = 1, height = 1;
  const progs = {};
  const stats = { calls: 0, tris: 0 };

  // ---------- programs ----------
  const SAMPLERS = { uTex: 0, uMask: 1, uShadow: 2, uLampMap: 3, uSigns: 4, uAtlas: 5, uClouds: 5, uLabels: 5, uScreen: 5, uMirror: 6, uScene: 5 };
  function prog(name, flags = []) {
    const key = name + flags.join();
    let p = progs[key];
    if (!p) {
      p = progs[key] = program(gl, SHADERS[name](flags));
      p.ready = false;
    }
    return p;
  }
  function use(p) {
    const u = p.use();
    if (!p.ready) {
      for (const [n, i] of Object.entries(SAMPLERS)) if (u[n]) gl.uniform1i(u[n], i);
      p.ready = true;
    }
    return u;
  }
  const variant = () => (shadowOn ? (tier.soft && !software ? ['SOFT'] : []) : ['NOSHADOW']);
  const lite = () => (software ? ['LITE'] : []);
  // Optional effects get their own program variants so dry daylight stays cheap.
  function groundFlags(fl, a, lamps) {
    const f = [...fl, ...lite()];
    if (lamps) f.push('LAMPS');
    if (a.wet > 0.01) f.push('WET');
    return f;
  }
  const tone = (c, e) => { c *= e; return Math.sqrt(Math.min(1, Math.max(0, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14)))); };
  let shadowOn = false;

  // ---------- textures ----------
  const white = texture(gl, { width: 1, height: 1, data: new Uint8Array([255, 255, 255, 255]) }, { mips: false });
  const black = texture(gl, { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 255]) }, { mips: false });
  function arrayTex(size, fill) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    if (fill) {
      const d = new Uint8Array(4 * LAYER_COUNT);
      for (let i = 0; i < LAYER_COUNT; i++) d.set(fill(i), i * 4);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, LAYER_COUNT, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    } else {
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1, gl.RGBA8, size, size, LAYER_COUNT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso && !software) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      if (software) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    }
    return t;
  }
  let texArr = arrayTex(1, (i) => (i === L.asphalt ? [90, 90, 90, 255] : i === 0 ? [255, 255, 255, 255] : [150, 140, 130, 255]));
  let maskArr = arrayTex(1, () => [255, 255, 255, 255]);
  let clouds = black, signs = white, labels = black, lampMap = black, lampRect = [0, 0];

  function fillArray(bitmap, cols, pad) {
    const tile = bitmap.width / cols, size = tile - pad * 2, t = arrayTex(size);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, bitmap.width);
    for (let i = 0; i < LAYER_COUNT; i++) {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, (i % cols) * tile + pad);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, Math.floor(i / cols) * tile + pad);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    return t;
  }

  // ---------- geometry ----------
  const chunks = new Map(), statics = [];
  let water = null, route = null;
  const emptyVao = gl.createVertexArray();

  function makeBatch(mesh, capacity = 64, extra = {}) {
    const m = uploadMesh(gl, mesh);
    const b = { mesh: m, cap: capacity, data: new Float32Array(capacity * INST), count: 0, ibuf: gl.createBuffer(), hubs: [0, 0, 0, 0], stretch: [1, 1, 1], atlas: null, cond: 1, ...extra };
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.ibuf);
    gl.bufferData(gl.ARRAY_BUFFER, b.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, INST * 4, i * 16); gl.vertexAttribDivisor(5 + i, 1);
    }
    gl.bindVertexArray(null);
    b.push = (x, y, z, yaw, r, g, bl, s, a0 = 0, a1 = 0, a2 = 0, a3 = 0) => {
      if (b.count >= b.cap) {
        if (b.count >= 4096) return;
        b.cap *= 2; const d = new Float32Array(b.cap * INST); d.set(b.data); b.data = d; b.grown = true;
      }
      const o = b.count++ * INST, d = b.data;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = yaw; d[o + 4] = r; d[o + 5] = g; d[o + 6] = bl; d[o + 7] = s; d[o + 8] = a0; d[o + 9] = a1; d[o + 10] = a2; d[o + 11] = a3;
    };
    return b;
  }
  function upload(b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.ibuf);
    if (b.grown) { gl.bufferData(gl.ARRAY_BUFFER, b.data.byteLength, gl.DYNAMIC_DRAW); b.grown = false; }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.count * INST);
  }
  const models = propModels();
  const propBatch = {};
  for (const k of ['tree', 'treeFar', 'lamp', 'post', 'pole', 'bench', 'bin', 'hydrant', 'stop']) propBatch[k] = makeBatch(models[k], 128);

  function draw(m, start = 0, count = m.count) {
    if (!count) return;
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, count, m.type, start * m.size);
    stats.calls++; stats.tris += count / 3;
  }
  function drawBatch(b) {
    if (!b.count) return;
    gl.bindVertexArray(b.mesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, b.mesh.count, b.mesh.type, 0, b.count);
    stats.calls++; stats.tris += b.mesh.count / 3 * b.count;
  }

  // ---------- effects ----------
  const quad = buffer(gl, gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
  function fxList(cap = 256) {
    const l = { data: new Float32Array(cap * FX), count: 0, vao: gl.createVertexArray(), buf: gl.createBuffer() };
    gl.bindVertexArray(l.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferData(gl.ARRAY_BUFFER, l.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FX * 4, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
    l.push = (x, y, z, mode, w, h, yaw, a, r, g, b, shape) => {
      if (l.count >= cap) return;
      l.data.set([x, y, z, mode, w, h, yaw, a, r, g, b, shape], l.count++ * FX);
    };
    return l;
  }
  const fx = fxList(512), glow = fxList(256);

  const RAIN = 2400, rainData = new Float32Array(RAIN * 8);
  for (let i = 0; i < RAIN; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); rainData.set([x, y, z, 0, x, y, z, 1], i * 8); }
  const rainVao = gl.createVertexArray();
  gl.bindVertexArray(rainVao); buffer(gl, gl.ARRAY_BUFFER, rainData);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  function lineMesh(data) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = buffer(gl, gl.ARRAY_BUFFER, data);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, vb, count: data.length / 3 };
  }

  // ---------- render targets ----------
  let shadow = null;
  const shadowMat = mat4(), shadowVP = mat4();
  let shadowState = { x: 1e9, z: 1e9, dir: [0, 0, 0], dirty: true, age: 0 };
  function makeShadow(size) {
    if (shadow) { gl.deleteTexture(shadow.tex); gl.deleteFramebuffer(shadow.fb); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    shadow = { tex, fb, size };
    shadowState.dirty = true;
  }
  function makeTarget(w, h, mips = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.min(6, Math.floor(Math.log2(Math.max(w, h))) + 1) : 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, depth, fb, w, h };
  }
  // Multisampled target for anti-aliasing; resolved into `scene` before post.
  function makeMultisampled(w, h, samples) {
    const fb = gl.createFramebuffer(), color = gl.createRenderbuffer(), depth = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    for (const [rb, format, at] of [[color, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT]]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, color, depth, samples, ok };
  }
  const freeTarget = (t) => { if (t) { if (t.tex) gl.deleteTexture(t.tex); if (t.color) gl.deleteRenderbuffer(t.color); gl.deleteRenderbuffer(t.depth); gl.deleteFramebuffer(t.fb); } };
  let msaa = null;
  let scene = null, mirror = null, mirrorAt = -1;

  // ---------- frame ----------
  const view = mat4(), proj = mat4(), vp = mat4(), invView = mat4(), planes = new Float32Array(24);
  let F = null;

  function common(u, cam) {
    const a = F.atmo;
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    if (u.uEye) gl.uniform3fv(u.uEye, cam.eye);
    if (u.uLight) gl.uniform3fv(u.uLight, a.light);
    if (u.uSun) gl.uniform3fv(u.uSun, a.sun);
    if (u.uAmbSky) gl.uniform3fv(u.uAmbSky, a.ambSky);
    if (u.uAmbGround) gl.uniform3fv(u.uAmbGround, a.ambGround);
    if (u.uFogCol) gl.uniform3fv(u.uFogCol, a.fogCol);
    if (u.uFog) gl.uniform4f(u.uFog, a.near, a.far, a.exposure * EXPOSURE, a.night);
    if (u.uFogK) { const k = 1 / Math.max(1, a.far - a.near); gl.uniform3f(u.uFogK, -a.near * k, k, 0.4 * a.day); }
    if (u.uFogOut) { const e = a.exposure * EXPOSURE; gl.uniform3f(u.uFogOut, tone(a.fogCol[0], e), tone(a.fogCol[1], e), tone(a.fogCol[2], e)); }
    if (u.uEnv) gl.uniform4f(u.uEnv, F.time % 1000, a.wet, a.day, F.lights ? a.night * 2.0 : 0);
    if (u.uShadowMat) gl.uniformMatrix4fv(u.uShadowMat, false, shadowMat);
    if (u.uShadowOn) gl.uniform1f(u.uShadowOn, shadow ? 1.2 / shadow.size : 0);
    if (u.uLampRect) gl.uniform4f(u.uLampRect, lampRect[0], lampRect[1], 0, 0);
    const c = F.beam;
    if (u.uCar) gl.uniform4f(u.uCar, c ? c.x : 0, c ? c.z : 0, c ? c.fx : 0, c ? c.fz : 1);
    if (u.uBeam) gl.uniform2f(u.uBeam, c ? c.strength : 0, 0);
  }
  const bind = (unit, t, target = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); };

  function gatherProps(x, z, range, cull) {
    for (const k in propBatch) propBatch[k].count = 0;
    for (const c of chunks.values()) {
      if (Math.abs(c.x - x) > range + CHUNK / 2 || Math.abs(c.z - z) > range + CHUNK / 2) continue;
      for (const k in c.props) {
        const list = c.props[k], lim = SMALL.has(k) ? Math.min(range, tier.small) : range;
        for (let i = 0; i < list.length; i += 4) {
          const px = list[i], pz = list[i + 1], d = Math.hypot(px - x, pz - z);
          if (d > lim) continue;
          if (cull && !sphereVisible(planes, px, 4, pz, 6 * list[i + 3])) continue;
          if (k === 'tree') {
            const t = 0.85 + 0.15 * Math.sin(px);
            propBatch[d > 90 ? 'treeFar' : 'tree'].push(px, 0, pz, list[i + 2], t, t, t * 0.9, list[i + 3]);
          } else propBatch[k].push(px, 0, pz, list[i + 2], 1, 1, 1, 1);
        }
      }
    }
    for (const k in propBatch) if (propBatch[k].count) upload(propBatch[k]);
  }

  function renderShadow(focus, dir) {
    const size = tier.shadow;
    if (!shadow || shadow.size !== size) makeShadow(size);
    const s = shadowState;
    s.age++;
    const moved = Math.hypot(focus[0] - s.x, focus[2] - s.z), turned = 1 - (dir[0] * s.dir[0] + dir[1] * s.dir[1] + dir[2] * s.dir[2]);
    // The sun drifts slowly; on software GPUs refresh less often.
    const drift = software ? 4e-4 : 2e-5;
    if (!s.dirty && moved < 14 && turned < drift) return;
    if (s.dirty && moved < 14 && s.age < 20 && turned < 2e-5) return;
    shadowState = { x: focus[0], z: focus[2], dir: [...dir], dirty: false, age: 0 };
    const b = normalize([...dir]);
    let r = cross([0, 0, 1], b); if (Math.hypot(...r) < 1e-4) r = [1, 0, 0];
    normalize(r);
    const u = cross(b, r);
    const c = snapToTexels([focus[0], 0, focus[2]], r, u, SHADOW_RANGE * 2 / size);
    const eye = [c[0] + b[0] * 200, c[1] + b[1] * 200, c[2] + b[2] * 200];
    const v = viewFromBasis(mat4(), eye, r, u, b), p = ortho(mat4(), -SHADOW_RANGE, SHADOW_RANGE, -SHADOW_RANGE, SHADOW_RANGE, 1, 420);
    multiply(shadowVP, p, v);
    multiply(shadowMat, new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.4995, 1]), shadowVP);
    const sp = frustum(shadowVP);
    bind(2, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb);
    gl.viewport(0, 0, size, size);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    let un = use(prog('depth'));
    gl.uniformMatrix4fv(un.uViewProj, false, shadowVP);
    for (const ch of chunks.values()) if (ch.shell && boxVisible(sp, ch.shell.box)) draw(ch.shell);
    for (const m of statics) if (boxVisible(sp, m.box)) draw(m);
    gatherProps(focus[0], focus[2], SHADOW_RANGE * 1.3, false);
    un = use(prog('depth', ['INSTANCED']));
    gl.uniformMatrix4fv(un.uViewProj, false, shadowVP);
    bind(1, maskArr, gl.TEXTURE_2D_ARRAY);
    for (const k of ['tree', 'treeFar', 'lamp', 'post', 'pole']) drawBatch(propBatch[k]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const visible = [];
  function renderWorld(cam, aspect, far, isMirror, keep = false) {
    const { r, u, b } = basis(cam.eye, cam.target, cam.roll || 0);
    viewFromBasis(view, cam.eye, r, u, b);
    perspective(proj, cam.fov, aspect, 0.15, far);
    multiply(vp, proj, view);
    frustum(vp, planes);
    const fl = variant();
    const ex = cam.eye[0], ez = cam.eye[2];
    visible.length = 0;
    for (const c of chunks.values()) {
      c.d = Math.hypot(Math.max(0, Math.abs(c.x - ex) - CHUNK / 2), Math.max(0, Math.abs(c.z - ez) - CHUNK / 2));
      if (c.d < far) visible.push(c);
    }
    visible.sort((p, q) => p.d - q.d);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.clear(keep ? gl.STENCIL_BUFFER_BIT : gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    // Characters and vehicles first: they cover the most expensive pixels.
    if (F.people.length && !(isMirror && software)) {
      const un = use(prog('skin', shadowOn ? [] : ['NOSHADOW']));
      common(un, cam);
      for (const p of F.people) {
        if (!sphereVisible(planes, p.x, 1, p.z, 1.5)) continue;
        if (isMirror && Math.hypot(p.x - ex, p.z - ez) > 40) continue;
        const m = p.model;
        gl.uniform3f(un.uMin, m.box[0], m.box[1], m.box[2]);
        gl.uniform3f(un.uSize, m.box[3] - m.box[0], m.box[4] - m.box[1], m.box[5] - m.box[2]);
        gl.uniform4fv(un.uBones, p.bones);
        gl.uniform4f(un.uPlace, p.x, p.y, p.z, p.yaw);
        gl.uniform4f(un.uPose, p.scale, (p.mouth || 0) * (m.drop || 0), p.fall || 0, p.fill || 0);
        gl.uniform1f(un.uCut, m.alpha ? 0.45 : -1);
        bind(5, m.tex);
        if (p.far && m.far) draw(m.mesh, m.near, m.far); else draw(m.mesh, 0, m.near);
      }
    }
    gatherProps(ex, ez, isMirror ? (software ? 60 : 120) : Math.min(tier.props, far), true);
    const groups = [[], [], [], []];
    for (const k in propBatch) if (propBatch[k].count) groups[k.startsWith('tree') ? 3 : 0].push(propBatch[k]);
    for (const bt of F.batches) if (bt.count) groups[bt.atlas ? 1 : bt.tint ? 2 : 0].push(bt);
    ['', 'ATLAS', 'TINTALL', 'CUTOUT'].forEach((g, i) => {
      if (!groups[i].length) return;
      const un = use(prog('world', g ? [...fl, g] : fl));
      common(un, cam);
      for (const bt of groups[i]) {
        gl.uniform4fv(un.uHubs, bt.hubs); gl.uniform4f(un.uStretch, bt.stretch[0], bt.stretch[1], bt.stretch[2], bt.steer || 0);
        if (bt.atlas) { bind(5, bt.atlas); gl.uniform1f(un.uCond, bt.cond); }
        drawBatch(bt);
      }
    });

    const A = F.atmo;
    let un = use(prog('build', A.night > 0.02 ? [...fl, 'NIGHT'] : fl));
    common(un, cam);
    for (const c of visible) if (c.shell && boxVisible(planes, c.shell.box)) draw(c.shell);
    for (const m of statics) if (boxVisible(planes, m.box)) draw(m);
    if (!isMirror) {
      un = use(prog('build', [...fl, 'DETAIL']));
      common(un, cam);
      for (const c of visible) if (c.detail && c.d < tier.detail && boxVisible(planes, c.detail.box)) draw(c.detail);
    }

    // Ground layers share one plane. Draw the top layer first and claim each
    // pixel in the stencil buffer, so layers beneath cost no shading.
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.NOTEQUAL, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    const ground = visible.filter((c) => c.ground && boxVisible(planes, c.ground.box));
    const layer = (l) => { for (const c of ground) { if (l === 4 && c.d > (isMirror ? 60 : 260)) continue; draw(c.ground, c.ranges[l * 2], c.ranges[l * 2 + 1]); } };
    const lamps = (F.lights && A.night > 0.01) || (F.beam && F.beam.strength > 0.01);
    un = use(prog('ground', [...fl, 'MARKS', ...(lamps ? ['LAMPS'] : [])]));
    common(un, cam);
    layer(4);
    const gp = prog('ground', groundFlags(fl, A, lamps));
    un = use(gp);
    common(un, cam);
    for (let l = GROUND.length - 2; l >= 1; l--) layer(l);
    if (water) {
      const wu = use(prog('water'));
      common(wu, cam);
      draw(water);
      use(gp);
    }
    layer(0);
    if (base) draw(base);
    gl.disable(gl.STENCIL_TEST);

    gl.depthMask(false);
    const t = Math.tan(cam.fov * Math.PI / 360);
    for (let i = 0; i < 3; i++) { invView[i] = r[i] * t * aspect; invView[4 + i] = u[i] * t; invView[8 + i] = -b[i]; }
    un = use(prog('sky', A.day < 0.9 ? ['NIGHT'] : []));
    common(un, cam);
    gl.uniformMatrix4fv(un.uInvView, false, invView);
    gl.uniform3fv(un.uSunPath, F.atmo.sunPath);
    gl.uniform2f(un.uSky, F.atmo.gold, F.atmo.cloud);
    bind(5, clouds);
    gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, SKY_GRID * SKY_GRID * 6); stats.calls++;

    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    un = use(prog('line'));
    common(un, cam);
    if (route) { gl.uniform4f(un.uColor, 0.77, 0.96, 0.47, 0.6); gl.bindVertexArray(route.vao); gl.drawArrays(gl.TRIANGLES, 0, route.count); stats.calls++; }
    if (!isMirror && tier.wires) {
      gl.uniform4f(un.uColor, 0.11, 0.12, 0.14, 0.7);
      for (const c of visible) if (c.wires && c.d < tier.wires) { gl.bindVertexArray(c.wires.vao); gl.drawArrays(gl.LINES, 0, c.wires.count); stats.calls++; }
    }
    if ((fx.count || glow.count) && !(isMirror && software)) {
      un = use(prog('fx'));
      common(un, cam);
      gl.uniform3fv(un.uRight, r); gl.uniform3fv(un.uUp, u);
      bind(5, labels);
      if (fx.count) { gl.bindVertexArray(fx.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, fx.count); stats.calls++; }
      if (glow.count) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.bindVertexArray(glow.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, glow.count); stats.calls++; gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    }
    if (F.atmo.rain > 0.02 && !isMirror) {
      un = use(prog('rain'));
      common(un, cam);
      gl.uniform1f(un.uFall, (F.time * 14.5) % 5600);
      gl.uniform4f(un.uColor, 0.75, 0.83, 0.92, 0.38 * F.atmo.rain * (0.5 + 0.5 * F.atmo.day));
      gl.bindVertexArray(rainVao); gl.drawArrays(gl.LINES, 0, Math.floor(tier.rain * Math.min(1, F.atmo.rain * 1.2)) * 2); stats.calls++;
    }
    gl.disable(gl.BLEND); gl.depthMask(true);
    return { r, u, b };
  }

  function renderCabin(cab, cam, aspect, bs) {
    const a = F.atmo, un = use(prog('cabin', lite()));
    perspective(proj, cam.fov, aspect, 0.05, 10);
    viewFromBasis(view, [0, 0, 0], bs.r, bs.u, bs.b);
    const c = Math.cos(cab.yaw), s = Math.sin(cab.yaw);
    const model = new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
    model[12] = cab.offset[0] * c + cab.offset[2] * s; model[13] = cab.offset[1]; model[14] = -cab.offset[0] * s + cab.offset[2] * c;
    gl.uniformMatrix4fv(un.uProj, false, proj);
    gl.uniformMatrix4fv(un.uModel, false, multiply(mat4(), view, model));
    gl.uniformMatrix4fv(un.uWheel, false, cab.wheel);
    const L3 = a.light;
    gl.uniform3f(un.uSunLocal, L3[0] * c - L3[2] * s, L3[1], L3[0] * s + L3[2] * c);
    gl.uniform3fv(un.uSun, a.sun);
    // Cabin fill light is mostly neutral so dark trim does not turn blue.
    const fill = (a.ambSky[0] + a.ambSky[1] + a.ambSky[2]) / 3, cab1 = (v) => (v * 0.3 + fill * 0.7) * 2.6 + 0.04;
    gl.uniform3f(un.uAmb, cab1(a.ambSky[0]), cab1(a.ambSky[1]), cab1(a.ambSky[2]));
    gl.uniform1f(un.uNight, a.night);
    gl.uniform1f(un.uExposure, a.exposure * EXPOSURE / 1.6667);
    bind(5, cab.screen || black); bind(6, mirror ? mirror.tex : black);
    for (const m of cab.meshes) if (m) draw(m);
  }

  let base = null;
  const EXPOSURE = 1.0;

  function resize() {
    const w = Math.max(1, Math.round(innerWidth * opts.ratio)), h = Math.max(1, Math.round(innerHeight * opts.ratio));
    if (w === width && h === height && canvas.width === w) return;
    width = canvas.width = w; height = canvas.height = h;
    freeTarget(scene); scene = null; freeTarget(msaa); msaa = null;
  }

  const api = {
    gl, software, stats, fx, glow, models,
    get aspect() { return innerWidth / innerHeight; },
    configure(o) {
      opts = { ...opts, ...o };
      tier = TIERS[opts.tier] || TIERS.high;
      if (software) tier = { ...tier, shadow: 1024, detail: Math.min(tier.detail, 140), props: Math.min(tier.props, 220), small: 80, wires: 0, mirror: 1, rain: 500 };
      resize();
    },
    resize,
    // Kick off compilation of the programs the first frame needs.
    warm() {
      shadowOn = !!opts.shadows;
      const fl = variant();
      prog('build', fl); prog('build', [...fl, 'DETAIL']); prog('ground', [...fl, ...lite()]); prog('ground', [...fl, 'MARKS']);
      prog('world', fl); prog('world', [...fl, 'CUTOUT']); prog('world', [...fl, 'TINTALL']);
      prog('skin', shadowOn ? [] : ['NOSHADOW']); prog('sky'); prog('water'); prog('fx'); prog('line');
      if (shadowOn) { prog('depth'); prog('depth', ['INSTANCED']); }
    },
    // Programs needed shortly after the first frame.
    warmLater() { prog('world', [...variant(), 'ATLAS']); prog('cabin', lite()); },
    setSurfaces({ color, mask, sky, cols, pad = 0 }) {
      if (color) { gl.deleteTexture(texArr); texArr = fillArray(color, cols, pad); }
      if (mask) { gl.deleteTexture(maskArr); maskArr = fillArray(mask, cols, pad); }
      if (sky) { clouds = texture(gl, sky, { mips: false }); gl.bindTexture(gl.TEXTURE_2D, clouds); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
    },
    setSigns(c) { signs = texture(gl, c); },
    setLabels(c) { if (labels !== black) { gl.bindTexture(gl.TEXTURE_2D, labels); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); } else labels = texture(gl, c); },
    setBase(mesh) { base = uploadMesh(gl, mesh); },
    setWater(mesh) { if (mesh) water = uploadMesh(gl, mesh); },
    addStatic(mesh) { statics.push(uploadMesh(gl, mesh)); shadowState.dirty = true; },
    // Top-down map of street-lamp light, sampled by every lit surface at night.
    setLamps(list, W, H) {
      const k = 1 / 4, w = Math.ceil(W * k), h = Math.ceil(H * k), d = new Uint8Array(w * h), R = 5;
      for (let i = 0; i < list.length; i += 3) {
        const cx = list[i] * k, cz = list[i + 2] * k;
        for (let y = Math.max(0, Math.floor(cz - R)); y <= Math.min(h - 1, cz + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, cx + R); x++) {
          const f = Math.max(0, 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cz) / R);
          d[y * w + x] = Math.min(255, d[y * w + x] + f * f * 255);
        }
      }
      if (lampMap !== black) gl.deleteTexture(lampMap);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      lampMap = texture(gl, { width: w, height: h, data: d, format: gl.RED }, { mips: false });
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      lampRect = [k / w, k / h];
    },
    addChunk(c) {
      const old = chunks.get(c.key);
      if (old) api.dropChunk(c.key);
      chunks.set(c.key, {
        ...c, ground: c.ground && uploadMesh(gl, c.ground), shell: c.shell && uploadMesh(gl, c.shell),
        detail: c.detail && uploadMesh(gl, c.detail), wires: c.wires && lineMesh(c.wires),
      });
      if (Math.hypot(c.x - shadowState.x, c.z - shadowState.z) < CHUNK + SHADOW_RANGE) shadowState.dirty = true;
    },
    setProps(key, props) { const c = chunks.get(key); if (c) c.props = props; },
    dropChunk(key) {
      const c = chunks.get(key);
      if (!c) return;
      freeMesh(gl, c.ground); freeMesh(gl, c.shell); freeMesh(gl, c.detail);
      if (c.wires) { gl.deleteVertexArray(c.wires.vao); gl.deleteBuffer(c.wires.vb); }
      chunks.delete(key);
    },
    setRoute(points) {
      if (route) { gl.deleteVertexArray(route.vao); gl.deleteBuffer(route.vb); route = null; }
      if (!points || points.length < 2) return;
      const out = [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * 0.7, ny = dx / l * 0.7, S = 1 / 1.5;
        const q = [[a.x + nx, a.y + ny], [a.x - nx, a.y - ny], [b.x + nx, b.y + ny], [b.x - nx, b.y - ny]].map(([x, y]) => [x * S, 0.17, y * S]);
        out.push(...q[0], ...q[1], ...q[2], ...q[1], ...q[3], ...q[2]);
      }
      route = lineMesh(new Float32Array(out));
    },
    makeBatch,
    mesh: (m) => uploadMesh(gl, m),
    texture: (src, o) => texture(gl, src, o),
    updateTexture(t, src) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    },
    skin(model, tex) {
      const mesh = uploadMesh(gl, { vertices: model.vb, index: model.idx, box: model.box }, () => {
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 24, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 24, 8);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 24, 12);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 24, 16);
        gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 24, 20);
      });
      return { ...model, mesh, tex };
    },
    render(frame) {
      F = frame;
      stats.calls = stats.tris = 0;
      resize();
      for (const b of F.batches) if (b.count) upload(b);
      for (const l of [fx, glow]) if (l.count) { gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.count * FX); }
      const a = F.atmo;
      shadowOn = !!opts.shadows && a.sun[0] + a.sun[1] > 0.08;
      if (shadowOn) renderShadow(F.focus || F.cam.eye, a.light);
      else if (!shadow) makeShadow(16);
      bind(0, texArr, gl.TEXTURE_2D_ARRAY); bind(1, maskArr, gl.TEXTURE_2D_ARRAY); bind(2, shadow.tex); bind(3, lampMap); bind(4, signs);
      const far = Math.min(opts.far, a.far + 20);
      if (F.cabin) {
        mirror ||= software ? makeTarget(288, 48) : makeTarget(384, 64);
        if (F.time - mirrorAt > tier.mirror || F.time < mirrorAt || F.cabin.snap) {
          mirrorAt = F.time;
          bind(6, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.fb); gl.viewport(0, 0, mirror.w, mirror.h);
          const e = F.cam.eye, h = F.cabin.heading;
          renderWorld({ eye: e, target: [e[0] - Math.sin(h) * 10, e[1] - 0.55, e[2] - Math.cos(h) * 10], fov: 26 }, 6, software ? 140 : 240, true);
        }
      }
      const post = opts.post && !software;
      if (post) {
        scene ||= makeTarget(width, height, true);
        if (msaa && msaa.samples !== tier.samples) { freeTarget(msaa); msaa = null; }
        msaa ||= makeMultisampled(width, height, tier.samples);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, post ? (msaa.ok ? msaa.fb : scene.fb) : null);
      gl.viewport(0, 0, width, height);
      const aspect = innerWidth / innerHeight;
      if (F.cabin) {
        // The cabin goes first, in its own slice of the depth range, so the
        // city hidden behind the dashboard is never shaded.
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.depthRange(0, 0.02);
        renderCabin(F.cabin, F.cam, aspect, basis(F.cam.eye, F.cam.target, F.cam.roll || 0));
        gl.depthRange(0.02, 1);
        renderWorld(F.cam, aspect, far, false, true);
        gl.depthRange(0, 1);
      } else renderWorld(F.cam, aspect, far, false);
      if (post) {
        if (msaa.ok) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.fb);
          gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.DEPTH_TEST);
        const un = use(prog('post'));
        bind(5, scene.tex);
        const bloom = a.night > 0.2 && opts.tier === 'high';
        if (bloom) gl.generateMipmap(gl.TEXTURE_2D);
        gl.uniform3f(un.uPost, 0.28, 1, bloom ? 0.6 * a.night : 0);
        gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindVertexArray(null);
    },
    lost: () => gl.isContextLost(),
  };
  return api;
}
