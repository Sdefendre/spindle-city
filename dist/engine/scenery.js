// Street signs, traffic signals and other small live scenery.
import { aspect as signalAspect, density, network } from '../traffic-core.js';
import { createMesh } from './mesh.js';

const S = 1 / 1.5;
const SHOPS = [['TIDEWATER BOOKS', '#193730'], ['HARBOR COFFEE', '#582f22'], ['MILL DISTRICT PRESS', '#203142'], ['Atlas Barber Shop', '#492321'],
  ['Wharf & Willow', '#29372b'], ['COMMON THREAD', '#263e44'], ['Seabird Bakery', '#5b3923'], ['BAY STATE OPTICAL', '#213044']];

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function shopSigns() {
  const c = canvas(512, 512), x = c.getContext('2d');
  x.textAlign = 'center'; x.textBaseline = 'middle';
  SHOPS.forEach(([name, col], i) => {
    const y = i * 64;
    x.fillStyle = col; x.fillRect(0, y, 512, 64);
    x.fillStyle = '#d6bc87'; x.fillRect(10, y + 5, 492, 1.5); x.fillRect(10, y + 57, 492, 1.5);
    x.font = i % 2 ? 'bold 36px Georgia, serif' : 'bold 32px system-ui, sans-serif';
    x.fillStyle = '#f6ead1'; x.fillText(name, 256, y + 33, 450);
  });
  return c;
}

// Keeps the 32 nearest text signs in one shared texture.
export function createLabels(renderer) {
  const all = [], seen = new Set(), slots = new Array(32).fill(null);
  let c = null, ctx = null, at = [1e9, 1e9], dirty = false;
  function drawSlot(i, s) {
    const x = (i % 2) * 512, y = (i >> 1) * 64;
    ctx.fillStyle = s.street ? '#203c35' : '#1f352e'; ctx.fillRect(x, y, 512, 64);
    ctx.strokeStyle = s.street ? '#e0e7cc' : '#cfc49b'; ctx.lineWidth = 3; ctx.strokeRect(x + 4, y + 4, 504, 56);
    ctx.fillStyle = s.street ? '#f0f2dc' : '#efe8cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = s.street ? '600 30px sans-serif' : '600 28px Georgia, serif';
    ctx.fillText(s.text, x + 256, y + 34, 470);
  }
  return {
    add(list) { for (const s of list) { const k = s.text + s.p[0].toFixed(1); if (!seen.has(k)) { seen.add(k); all.push(s); dirty = true; } } },
    draw(eye, light) {
      if (!all.length) return;
      if (dirty || Math.hypot(eye[0] - at[0], eye[2] - at[1]) > 25) {
        at = [eye[0], eye[2]]; dirty = false;
        const near = all.map((s) => [Math.hypot(s.p[0] - eye[0], s.p[2] - eye[2]), s]).filter((e) => e[0] < 160).sort((a, b) => a[0] - b[0]).slice(0, 32).map((e) => e[1]);
        const want = new Set(near);
        for (let i = 0; i < 32; i++) if (slots[i] && !want.delete(slots[i])) slots[i] = null;
        if (want.size) {
          if (!c) { c = canvas(1024, 1024); ctx = c.getContext('2d'); }
          for (const s of want) { const i = slots.indexOf(null); slots[i] = s; drawSlot(i, s); }
          renderer.setLabels(c);
        }
      }
      slots.forEach((s, i) => {
        if (!s) return;
        const hw = s.w / 2;
        if (s.street) renderer.fx.push(s.p[0], s.p[1], s.p[2], 3, hw, hw * 0.19, 0, 1, light, light, light, 10 + i);
        else renderer.fx.push(s.p[0], s.p[1], s.p[2], 2, hw, hw / 8, s.yaw, 1, light, light, light, 10 + i);
      });
    },
  };
}

const LIT = { red: [1, 0.15, 0.1], amber: [1, 0.72, 0.1], green: [0.1, 1, 0.53] };

export function createSignals(renderer, geo, props, previous) {
  const junctions = network(geo).junctions.filter((j) => j.signal);
  const mast = (len) => {
    const m = createMesh(64); m.mat('#3a454c');
    m.box(0, 0, 0, 0.18, 6, 0.18); m.box(-(len) / 2, 5.85, 0, len, 0.16, 0.16, 1, true);
    return renderer.makeBatch(m.finish(), 16);
  };
  const kit = previous?.kit || {
    masts: new Map(),
    head: renderer.makeBatch(renderer.models.signal, 40),
    bulb: renderer.makeBatch(renderer.models.bulb, 120, { tint: true, stretch: [0.3, 0.3, 0.06] }),
  };
  const { masts, head, bulb } = kit;
  let heads = [], px = 1e9, py = 1e9, budget = 0;
  const fixed = () => props.length - heads.length;
  return {
    kit,
    update(player, time, tier) {
      const count = (density[tier] || density.high).heads;
      if (Math.hypot(player.x - px, player.y - py) > 45 || budget !== count) {
        props.splice(fixed(), heads.length);
        px = player.x; py = player.y; budget = count; heads = [];
        const d2 = (j) => (j.x - px) ** 2 + (j.y - py) ** 2;
        for (const j of junctions.filter((j) => d2(j) < 360 ** 2).sort((a, b) => d2(a) - d2(b))) {
          for (const a of j.arms) {
            if (!a.incoming || heads.length >= count) continue;
            const dx = Math.sin(a.angle), dz = Math.cos(a.angle), off = a.road.width / 3 + 1, along = j.half / 1.5 + 1;
            const x = j.x * S + dx * along, z = j.y * S + dz * along, len = Math.round((off - 2) * 2) / 2;
            if (!masts.has(len)) masts.set(len, mast(len));
            heads.push({ j, axis: a.axis, angle: a.angle, x: x + dz * off, z: z - dx * off, hx: x + dz * 2, hz: z - dx * 2, dx, dz, len, radius: 0.13, kind: 'signal pole' });
          }
          if (heads.length >= count) break;
        }
        props.push(...heads);
      }
      for (const b of masts.values()) b.count = 0;
      head.count = bulb.count = 0;
      for (const h of heads) {
        masts.get(h.len).push(h.x, 0, h.z, h.angle, 1, 1, 1, 1);
        head.push(h.hx, 5.17, h.hz, h.angle, 1, 1, 1, 1);
        const on = signalAspect(h.j, h.axis, time);
        ['red', 'amber', 'green'].forEach((k, i) => {
          const c = k === on ? LIT[k] : [0.19, 0.21, 0.22];
          bulb.push(h.hx + h.dx * 0.22, 5.59 - i * 0.42, h.hz + h.dz * 0.22, h.angle, c[0], c[1], c[2], 1);
        });
      }
      return [head, bulb, ...masts.values()];
    },
  };
}
