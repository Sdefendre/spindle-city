// Vehicle appearance: instanced batches per model, with procedural stand-ins
// until the baked meshes arrive.
import { classes } from '../vehicle-core.js';
import { carModel } from './models.js';
import { expandMesh } from './modelfmt.js';
import { loadAsset } from './assets.js';
import { rgb } from './mesh.js';

export const EVS = { y: 'Model Y', three: 'Model 3', x: 'Model X', truck: 'Cybertruck' };
const EV_PAINT = { y: 0xe4e7ea, three: 0xa41025, x: 0x173756, truck: 0x969da2 };
const COLORS = ['#cd573b', '#254f62', '#ecdfc8', '#e9ae37', '#506f57', '#903535', '#a2b3bf'];
const RESPRAY = [null, '#237995', '#bc4435', '#f4b843'];
const EV_KEY = 'spindle-city-ev-v1';
const S = 1 / 1.5;

export function savedEV(storage) {
  try { const id = (storage || localStorage).getItem(EV_KEY); if (Object.hasOwn(EVS, id)) return id; } catch { /* default below */ }
  return 'y';
}
export function saveEV(id) { try { localStorage.setItem(EV_KEY, id); } catch { /* session only */ } }
export const evName = (id) => 'Tesla ' + EVS[id];

// Body state the traffic simulation and driving code expect on each car.
function body() {
  const root = { visible: true, userData: { brake: 0, pitch: 0, roll: 0 } };
  root.userData.setBrake = (v) => { root.userData.brake = v; };
  root.userData.setTilt = (p, r) => { root.userData.pitch = p; root.userData.roll = r; };
  return root;
}

export function makeCivilian(index) {
  const spec = classes[index % classes.length];
  return { root: body(), spec, model: spec.name, health: 100, color: COLORS[index % COLORS.length], variant: (index % 4) * 2 + (Math.floor(index / 4) % 2), spin: 0 };
}
export function makeEV(id, at) {
  return { root: body(), ...at, parked: true, speed: 0, velocity: 0, evId: id, model: evName(id), spin: 0 };
}

export function createFleetView(renderer) {
  const stand = new Map(), evs = new Map(), loading = new Map();
  let traffic = null;
  const all = [];
  const add = (b) => { all.push(b); return b; };
  const standIn = (k) => { if (!stand.has(k)) stand.set(k, add(renderer.makeBatch(carModel(k), 16))); return stand.get(k); };

  function loadEV(id, urgent = true) {
    if (!loading.has(id)) loading.set(id, loadAsset('ev-' + id, urgent).then((p) => {
      evs.set(id, add(renderer.makeBatch(expandMesh(p.views, 'body', p.mesh), 2, { hubs: p.hubs })));
    }).catch((e) => { loading.delete(id); throw e; }));
    return loading.get(id);
  }
  function loadTraffic() {
    return loadAsset('traffic').then(async (p) => {
      const atlas = renderer.texture(p.images.atlas), list = [];
      for (const [i, m] of p.models.entries()) {
        // One model per task keeps frames even while traffic streams in.
        await new Promise((r) => setTimeout(r, 0));
        list.push({
          near: add(renderer.makeBatch(expandMesh(p.views, 'n' + i, m.near), 8, { atlas })),
          far: add(renderer.makeBatch(expandMesh(p.views, 'f' + i, m.far), 16, { atlas })),
          // Damaged cars the player has driven get their own darkened batch.
          worn: null, src: () => expandMesh(p.views, 'n' + i, m.near), atlas,
        });
      }
      traffic = list;
    }).catch((e) => console.warn('Traffic models unavailable:', e.message));
  }

  function draw(cars, eye, dt, range, hidden, atmo) {
    for (const b of all) b.count = 0;
    for (const c of cars) {
      if (c === hidden || !c.root.visible) continue;
      const x = c.x * S, z = c.y * S, d = Math.hypot(x - eye[0], z - eye[2]);
      if (d > range) continue;
      const u = c.root.userData, health = c.health ?? 100, cond = Math.sqrt(0.22 + 0.0078 * health);
      c.spin = ((c.spin || 0) + (c.velocity ?? c.v ?? 0) * dt / 0.35) % 6.2832;
      const brake = health < 40 ? 0 : u.brake;
      let b, col;
      if (c.evId) { b = evs.get(c.evId) || standIn(c.evId); b.steer = c.steer || 0; col = rgb(RESPRAY[c.paint || 0] || EV_PAINT[c.evId]).map((v) => v / 255 * cond); }
      else if (traffic) {
        const t = traffic[c.variant];
        b = d > 70 ? t.far : t.near;
        if (health < 100) { t.worn ||= add(renderer.makeBatch(t.src(), 2, { atlas: t.atlas })); b = t.worn; b.cond = cond * cond; }
        col = c.paint ? rgb(RESPRAY[c.paint]).map((v) => v / 255) : [0, 0, 0];
      } else { b = standIn(c.model); col = rgb(RESPRAY[c.paint || 0] || c.color).map((v) => v / 255 * cond); }
      b.push(x, 0.02, z, c.heading, col[0], col[1], col[2], 1, u.pitch, u.roll, brake, c.spin);
      if (d < 120) {
        // Contact shadow, stretched a little away from the sun.
        const l = atmo.light, k = 0.6 * atmo.day * (1 - atmo.cloud);
        renderer.fx.push(x - l[0] * k, 0.06, z - l[2] * k, 0, 1.75, 3.2, c.heading, 0.75, 0.02, 0.03, 0.05, 4);
        if (atmo.night > 0.3 && !c.parked && d < 160) {
          const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
          renderer.glow.push(x + fx * 7, 0.08, z + fz * 7, 0, 2.6, 5.5, c.heading, 0.22 * atmo.night, 1, 0.92, 0.75, 1);
        }
      }
    }
    return all;
  }
  return { loadEV, loadTraffic, draw, has: (id) => evs.has(id) };
}
