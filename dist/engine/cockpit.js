// Driver's-seat interior: baked cabin meshes, live instrument screens and mirrors.
import { driverView, steeringInput } from '../cockpit-view.js';
import { speedValue } from '../settings-core.js';
import { drawDrivingDisplay, drawNavigation } from '../driving-view.js';
import { createMesh } from './mesh.js';
import { K } from './layers.js';
import { expandMesh } from './modelfmt.js';
import { loadAsset } from './assets.js';
import { mat4, multiply } from './math.js';

export { driverView };
const ACCENT = { y: '#007c6e', three: '#186cca', x: '#007a77', truck: '#a1460b' };
const W = 768, H = 640; // 0..480 centre screen, 480..640 cluster

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); }
const gearFor = (speed, reverse) => (reverse ? 'R' : Math.abs(speed) > 0.05 ? 'D' : 'P');

function dial(ctx, s, x, y, centred) {
  const gear = gearFor(s.speed, s.reverse);
  ctx.textAlign = centred ? 'center' : 'left';
  ctx.fillStyle = s.night ? '#deebfa' : '#18212c';
  ctx.font = '600 122px system-ui'; ctx.fillText(String(speedValue(s.speed, s.units)), x, y);
  ctx.font = '650 29px system-ui'; ctx.fillStyle = s.night ? '#a7bbcc' : '#354757';
  ctx.fillText(s.units.toUpperCase(), x, y + 38);
  ctx.textAlign = 'left';
  ['P', 'R', 'N', 'D'].forEach((m, i) => {
    ctx.fillStyle = gear === m ? (s.reverse ? '#e34445' : s.night ? '#82ede2' : '#111b23') : s.night ? '#687281' : '#677583';
    ctx.font = gear === m ? '800 34px system-ui' : '600 30px system-ui';
    ctx.fillText(m, 30 + i * 43, 47);
  });
}

function paint(ctx, buf, s, accent, cluster) {
  drawDrivingDisplay(buf.drive, 455, 580, { ...s, compact: true, labels: false });
  drawNavigation(buf.map, 569, 580, { ...s, markerScale: s.night ? 4 : 3 });
  ctx.setTransform(0.75, 0, 0, 0.75, 0, 0);
  ctx.drawImage(buf.drive.canvas, 0, 0);
  ctx.drawImage(buf.map.canvas, 455, 0);
  if (!s.night) { ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(buf.map.canvas, 455, 0); ctx.globalCompositeOperation = 'source-over'; }
  dial(ctx, s, 27, 175);
  ctx.fillStyle = s.night ? '#152026' : '#f7f9fb'; ctx.fillRect(455, 0, 569, 68);
  ctx.fillStyle = s.night ? '#394957' : '#bdc6ce'; ctx.fillRect(453, 0, 3, 580); ctx.fillRect(455, 68, 569, 3);
  ctx.fillStyle = s.night ? '#d9e8f4' : '#17232a'; ctx.font = '650 34px system-ui';
  ctx.fillText(s.road || 'Navigation', 482, 46, 360);
  ctx.textAlign = 'right'; ctx.fillText(s.time, 997, 46, 131); ctx.textAlign = 'left';
  ctx.fillStyle = '#111820'; ctx.fillRect(0, 580, 1024, 60);
  ctx.fillStyle = s.assist ? '#79e5cf' : '#d9e3e9'; ctx.font = '600 30px system-ui';
  ctx.fillText(s.assist ? 'Auto drive' : 'Manual', 28, 622);
  ctx.fillStyle = '#aebfcb'; ctx.textAlign = 'right'; ctx.fillText('Navigation', 996, 622); ctx.textAlign = 'left';
  ctx.fillStyle = s.night ? '#73c9ee' : accent; ctx.fillRect(455, 577, 569, 5);
  if (!cluster) return;
  ctx.setTransform(0.5, 0, 0, 0.5, 0, 480);
  ctx.fillStyle = '#080d13'; ctx.fillRect(0, 0, 820, 320);
  dial(ctx, { ...s, night: true }, 410, 162, true);
  ctx.textAlign = 'right'; ctx.fillStyle = '#d8e2e3'; ctx.font = '600 25px system-ui'; ctx.fillText(s.road, 782, 46, 252); ctx.textAlign = 'left';
  const bend = s.steer * 45;
  ctx.strokeStyle = s.assist ? '#63c6b7' : '#586471'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(251, 320); ctx.lineTo(360 + bend, 218); ctx.moveTo(569, 320); ctx.lineTo(460 + bend, 218); ctx.stroke();
  ctx.fillStyle = '#b8d4dd'; ctx.fillRect(398, 258, 24, 43);
}

// A flat panel rotated like the original (X then Y).
function panel(m, cx, cy, cz, w, h, rx, ry, u0, v0, u1, v1, round = 0) {
  const pt = (x, y) => {
    const y1 = y * Math.cos(rx), z1 = y * Math.sin(rx);
    return [cx + x * Math.cos(ry) + z1 * Math.sin(ry), cy + y1, cz - x * Math.sin(ry) + z1 * Math.cos(ry)];
  };
  m.normal(0, 0, 1);
  const v = (x, y) => m.vert(...pt(x, y), u0 + (x / w + 0.5) * (u1 - u0), v1 + (y / h + 0.5) * (v0 - v1));
  const c = v(0, 0), ring = [];
  const r = Math.min(round, w / 2, h / 2);
  for (let q = 0; q < 4; q++) for (let i = 0; i <= 3; i++) {
    const a = (q + i / 3) * Math.PI / 2, sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
    ring.push(v(sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r));
  }
  ring.forEach((k, i) => m.tri(c, k, ring[(i + 1) % ring.length]));
}

function panels(screens, mirrors) {
  const m = createMesh(128);
  m.mat('#ffffff', 0, K.sign);
  screens.forEach((s, i) => panel(m, s.x, s.y, s.z + 0.004, s.w, s.h, s.rx, s.ry, 0, i ? 480 / H : 0, i ? 410 / W : 1, i ? 1 : 480 / H, 0.016));
  m.mat('#ffffff', 0, K.unlit);
  for (const [x, y, z, yaw, u, span, w, h, r] of mirrors) panel(m, x + Math.sin(yaw) * 0.004, y, z + Math.cos(yaw) * 0.004, w * 2, h * 2, 0, yaw, u + span / 2, 1, u - span / 2, 0, r);
  return m.finish();
}

// Simple stand-in shown only if the baked cabin has not arrived.
function standIn() {
  const m = createMesh(256);
  m.mat('#2a2d31'); m.box(0.36, -1, -1.1, 1.9, 0.8, 0.6, 1, true);
  for (const s of [-1, 1]) { m.beam([0.36 + s * 0.88, -0.2, -1.2], [0.36 + s * 0.88, 0.34, -0.49], 0.05); m.box(0.36 + s * 0.9, -1, 0, 0.08, 0.8, 2.4); }
  m.box(0.36, 0.33, 0.2, 1.8, 0.06, 1.5, 1, true);
  m.mat('#1c1e22', 1);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, b = (i + 1) / 16 * 6.283; m.beam([Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0], [Math.cos(b) * 0.165, Math.sin(b) * 0.165, 0], 0.02); }
  m.box(0, -0.05, 0, 0.3, 0.1, 0.04, 1, true);
  return m.finish();
}

export function wheelMatrix(out, [x, y, z, rx], spin) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(spin), sz = Math.sin(spin);
  const A = new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, x, y, z, 1]);
  const B = new Float32Array([cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return multiply(out, A, B);
}

export function createCockpit(renderer) {
  let shell = null, shellLoad = null, ctx = null, buf = null, screen = null, fallback = null;
  const trims = new Map(), loading = new Set();
  const wheel = mat4();
  let steer = 0, paintedAt = -1e9, lastId = null, wasOn = false;

  function ensureScreens() {
    if (ctx) return;
    ctx = canvas(W, H);
    buf = { drive: canvas(455, 580), map: canvas(569, 580) };
    screen = renderer.texture(ctx.canvas, { mips: false });
  }
  function load(id, urgent = false) {
    shellLoad ||= loadAsset('cabin', urgent).then((p) => { shell = { mesh: renderer.mesh(expandMesh(p.views, 'shell', p.shell)), mirrors: p.mirrors }; })
      .catch((e) => { shellLoad = null; console.warn('Cabin unavailable:', e.message); });
    if (loading.has(id)) return shellLoad;
    loading.add(id);
    return Promise.all([shellLoad, loadAsset('cabin-' + id, urgent)]).then(([, p]) => {
      if (!shell) { loading.delete(id); return; }
      trims.set(id, { meshes: [shell.mesh, renderer.mesh(expandMesh(p.views, 'trim', p.mesh)), renderer.mesh(panels(p.screens, shell.mirrors))], wheel: p.wheel, cluster: p.screens.length > 1 });
    }).catch((e) => { loading.delete(id); console.warn('Cabin unavailable:', e.message); });
  }
  return {
    load,
    hide() { wasOn = false; },
    frame(seat, s, now, interval) {
      ensureScreens();
      load(seat.id, true);
      const t = trims.get(seat.id) || (fallback ||= {
        meshes: [renderer.mesh(standIn()), renderer.mesh(panels([{ w: 0.406, h: 0.254, x: 0.36, y: -0.295, z: -0.71, rx: -0.085, ry: -0.073 }], []))],
        wheel: [-0.105, -0.324, -0.59, -0.28], cluster: false,
      });
      const input = steeringInput(s.steer);
      steer += (-input * 1.08 - steer) * (1 - Math.exp(-24 * s.dt));
      const snap = !wasOn || lastId !== seat.id;
      if (snap || now - paintedAt > interval) {
        paintedAt = now; lastId = seat.id;
        paint(ctx, buf, { ...s.display(), reverse: s.reverse, night: s.night, time: s.time, steer: input }, ACCENT[seat.id] || '#0b7175', t.cluster);
        renderer.updateTexture(screen, ctx.canvas);
      }
      wasOn = true;
      return { meshes: t.meshes, wheel: wheelMatrix(wheel, t.wheel, steer), screen, yaw: s.heading - Math.PI, heading: s.heading, offset: [seat.shift, -seat.back * 0.18, -seat.back], snap };
    },
  };
}
