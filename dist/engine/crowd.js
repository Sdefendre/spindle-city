// Draws residents, hands detailed models to the nearest ones, and handles
// knockdowns and umbrellas.
import { createActor, NPC_MODELS } from './actors.js';
import { smooth } from './math.js';

const S = 1 / 1.5;
const UMBRELLAS = [0x233c62, 0x24242b, 0x258782, 0x922030, 0xd79430];
const seed = (id) => Math.imul(id + 1, 0x9e3779b1) >>> 0;
export function umbrellaColor(id) { const b = seed(id); return (b >>> 30) === 1 ? null : UMBRELLAS[(b >>> 16) % UMBRELLAS.length]; }
export function umbrellaOpen(id, rain) { const s = 0.06 + 0.25 * (seed(id) & 255) / 255; return smooth(s, s + 0.38, rain); }

// Lightweight knockdown: the body is thrown, tips over and slides to rest.
export function createKnockdowns(geo, cap = 6) {
  const fallen = [];
  const clear = (f) => { f.p.knocked = false; f.p.fall = null; };
  function knock(p, dx, dz, speed) {
    if (p.knocked) return;
    if (fallen.length >= cap) clear(fallen.shift());
    p.knocked = true; p.c.root.visible = false;
    const v = Math.min(10, speed) * 0.72;
    p.fall = { p, x: p.x * S, z: p.y * S, y: 0, vx: dx * v, vz: dz * v, vy: Math.min(2, speed * 0.08), yaw: Math.atan2(dx, dz), tilt: 0, age: 0 };
    fallen.push(p.fall);
  }
  return {
    fallen, knock,
    update(dt, car, people, player) {
      let hit = 0;
      const speed = car?.velocity || 0;
      if (Math.abs(speed) > 1) {
        const c = Math.cos(car.heading), s = Math.sin(car.heading), dir = Math.sign(speed);
        for (const p of people) {
          if (p.knocked || !p.c.root.visible) continue;
          const dx = (p.x - car.x) * S, dz = (p.y - car.y) * S;
          if (Math.abs(dx * c - dz * s) < 1.2 && Math.abs(dx * s + dz * c) < 2.75) {
            knock(p, s * dir, c * dir, Math.abs(speed));
            hit = Math.abs(speed); car.velocity *= 0.75;
          }
        }
      }
      for (let i = fallen.length - 1; i >= 0; i--) {
        const f = fallen[i];
        f.age += dt;
        const nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
        if (geo.blocked(nx / S, nz / S)) { f.vx *= -0.2; f.vz *= -0.2; } else { f.x = nx; f.z = nz; }
        f.vy -= 9.81 * dt; f.y = Math.max(0, f.y + f.vy * dt);
        if (f.y === 0) { f.vy = 0; const k = Math.exp(-5 * dt); f.vx *= k; f.vz *= k; }
        f.tilt = Math.min(Math.PI / 2, f.tilt + dt * 4.5);
        f.p.x = f.x / S; f.p.y = f.z / S;
        if (f.age > 16 && Math.hypot(f.p.x - player.x, f.p.y - player.y) > 90) { clear(f); fallen.splice(i, 1); }
      }
      return hit;
    },
  };
}

// The city's usual first resident leads the cast.
export function castOrder(cityId) {
  const first = cityId === 'new-bedford' ? 'manWorkwear' : 'womanCasual';
  return [first, ...NPC_MODELS.filter((m) => m !== first)];
}

// Each resident keeps the same look for the whole visit.
export function modelFor(id, cityId, opening = 0) {
  const list = castOrder(cityId), n = list.length;
  return list[(((id - opening) % n) + n) % n];
}

export function createCrowdView(renderer, cast, cityId) {
  const actors = new Map();
  const umbrellas = renderer.makeBatch(renderer.models.umbrella, 24);
  const order = castOrder(cityId);
  let opening = 0, available = order, warmed = 0;
  let chosen = new Set(), timer = 1;
  const actorFor = (p) => {
    let a = actors.get(p);
    if (!a) actors.set(p, (a = createActor(cast.standIn(p.variant), p.gaitOffset || 0)));
    return a;
  };
  const want = (p) => modelFor(p.id, cityId, opening);
  // Until a resident's own model arrives, borrow one that has.
  const pick = (p) => cast.get(want(p)) || cast.get(available[p.id % available.length]) || available.map(cast.get).find(Boolean);
  return {
    umbrellas,
    warm(limit, first = opening) {
      opening = first; warmed = Math.max(warmed, limit);
      available = order.slice(0, warmed);
      for (const id of available) cast.load(id);
    },
    ensure(p) { return cast.load(want(p), true); },
    // The resident in conversation always gets their detailed model.
    speaker(p, yaw, dt, talking, mouth, fill) {
      const a = actorFor(p);
      a.setModel(pick(p) || cast.standIn(p.variant));
      Object.assign(a, { x: p.x * S, y: 0.05, z: p.y * S, yaw, scale: p.scale, fall: 0, far: false, fill, mouth, posed: null });
      return a.pose(dt, false, false, talking);
    },
    draw(out, people, eye, dt, { limit, range, rain, skip }) {
      umbrellas.count = 0;
      if ((timer += dt) > 0.5) {
        timer = 0;
        const rank = (p) => Math.hypot(p.x * S - eye[0], p.y * S - eye[2]) - (chosen.has(p) ? 16 : 0);
        chosen = new Set(people.filter((p) => p.c.root.visible && !p.knocked).sort((a, b) => rank(a) - rank(b)).slice(0, limit));
      }
      for (const p of people) {
        if (p === skip) continue;
        if (p.fall) {
          const a = actorFor(p), f = p.fall;
          a.x = f.x; a.y = f.y; a.z = f.z; a.yaw = f.yaw; a.scale = p.scale; a.fall = f.tilt; a.far = false; a.fill = 0; a.mouth = 0;
          out.push(a.pose(0, false, false));
          continue;
        }
        if (!p.c.root.visible) continue;
        const x = p.x * S, z = p.y * S, d = Math.hypot(x - eye[0], z - eye[2]);
        if (d > range) continue;
        const a = actorFor(p), detailed = chosen.has(p) && pick(p);
        a.setModel(detailed || cast.standIn(p.variant));
        a.x = x; a.y = 0.05; a.z = z; a.yaw = p.c.root.rotation.y; a.scale = p.scale; a.fall = 0; a.fill = 0; a.mouth = 0; a.far = d > 28;
        // Distant walkers animate at a reduced rate.
        a.wait = (a.wait || 0) + dt;
        if (d < 40 || a.wait > 0.1 || a.posed !== a.model) { a.pose(a.wait, p.c.walking, p.c.running); a.wait = 0; a.posed = a.model; }
        out.push(a);
        if (d < 60) renderer.fx.push(x, 0.06, z, 0, 0.45, 0.45, 0, 0.4, 0.02, 0.03, 0.05, 0);
        const col = rain > 0.05 && d < 70 && umbrellaColor(p.id);
        if (col) {
          const o = umbrellaOpen(p.id, rain);
          if (o > 0.02) umbrellas.push(x - Math.cos(a.yaw) * 0.15, 2.1 * p.scale, z + Math.sin(a.yaw) * 0.15, a.yaw, ((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255, 0.3 + 0.7 * o);
        }
      }
    },
  };
}
