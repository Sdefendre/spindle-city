// Thin WebGL2 helpers.
import { STRIDE } from './mesh.js';

export function program(gl, [vs, fs]) {
  const p = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  let u = null;
  const prog = {
    p,
    // Uniform lookup is deferred so compilation can overlap other startup work.
    get u() {
      if (u) return u;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        if (gl.isContextLost()) return {};
        throw Error('Shader failed: ' + (shaders.map((s) => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(p)));
      }
      u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
        u[name] = gl.getUniformLocation(p, name);
      }
      return u;
    },
    use() { gl.useProgram(p); return prog.u; },
  };
  return prog;
}

export function buffer(gl, target, data, usage = gl.STATIC_DRAW) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage);
  return b;
}

export function meshAttribs(gl) {
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.BYTE, true, STRIDE, 20);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.UNSIGNED_BYTE, false, STRIDE, 23);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, 24);
}

export function uploadMesh(gl, mesh, setup = meshAttribs) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = buffer(gl, gl.ARRAY_BUFFER, mesh.vertices);
  setup(gl);
  const ib = buffer(gl, gl.ELEMENT_ARRAY_BUFFER, mesh.index);
  gl.bindVertexArray(null);
  return { vao, vb, ib, count: mesh.index.length, type: mesh.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, size: mesh.index.BYTES_PER_ELEMENT, box: mesh.box };
}

export function freeMesh(gl, m) {
  if (!m) return;
  gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib);
}

export function texture(gl, source, { repeat = false, mips = true, nearest = false } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (source.data) gl.texImage2D(gl.TEXTURE_2D, 0, source.format === gl.RED ? gl.R8 : gl.RGBA, source.width, source.height, 0, source.format || gl.RGBA, gl.UNSIGNED_BYTE, source.data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mips && !nearest) gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}
