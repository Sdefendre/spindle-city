// Animated characters: samples baked skinning poses and blends between gaits.
import { BONES, personModel, proceduralGait } from './models.js';
import { loadAsset } from './assets.js';
import { clamp } from './math.js';

const F = BONES * 12;
const NECK = 4, HEAD = 5;

export function decodeAnim(pack) {
  const k = pack.range / 32767, src = pack.views.anim, out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) out[i] = src[i] * k;
  return out;
}

// Writes the pose at `time` into `out`, blending with what is already there.
export function samplePose(model, clipName, time, out, weight = 1) {
  const clip = model.clips[clipName] || model.clips.walk || model.clips.idle;
  const f = (((time / clip.duration) % 1) + 1) % 1 * clip.count, i = Math.floor(f), t = f - i;
  const a = (clip.start + i) * F, b = (clip.start + ((i + 1) % clip.count)) * F, d = model.anim;
  if (weight >= 1) for (let k = 0; k < F; k++) out[k] = d[a + k] + (d[b + k] - d[a + k]) * t;
  else for (let k = 0; k < F; k++) out[k] += (d[a + k] + (d[b + k] - d[a + k]) * t - out[k]) * weight;
  return out;
}

// Rotate a bone's skinning matrix about a pivot (model space).
function turnBone(m, bone, px, py, pz, yaw, pitch, amount) {
  const cy = Math.cos(yaw * amount), sy = Math.sin(yaw * amount), cp = Math.cos(pitch * amount), sp = Math.sin(pitch * amount);
  // R = Ry * Rx
  const r = [cy, sy * sp, sy * cp, 0, cp, -sp, -sy, cy * sp, cy * cp];
  const o = bone * 12;
  for (let c = 0; c < 4; c++) {
    let x = m[o + c], y = m[o + 4 + c], z = m[o + 8 + c];
    if (c === 3) { x -= px; y -= py; z -= pz; }
    m[o + c] = r[0] * x + r[1] * y + r[2] * z + (c === 3 ? px : 0);
    m[o + 4 + c] = r[3] * x + r[4] * y + r[5] * z + (c === 3 ? py : 0);
    m[o + 8 + c] = r[6] * x + r[7] * y + r[8] * z + (c === 3 ? pz : 0);
  }
}

export function createActor(model, offset = 0) {
  const a = {
    model, bones: new Float32Array(F), x: 0, y: 0.05, z: 0, yaw: 0, scale: 1, mouth: 0, fall: 0, far: false, fill: 0,
    clip: 'idle', prev: null, time: offset, prevTime: 0, blend: 1,
    setModel(m) { if (m !== a.model) { a.model = m; a.prev = null; a.blend = 1; } },
    pose(dt, moving, running, talk = false, look = 0) {
      const clip = moving ? (running && a.model.clips.run ? 'run' : 'walk') : 'idle';
      if (clip !== a.clip) { a.prev = a.clip; a.prevTime = a.time; a.clip = clip; a.blend = 0; }
      const rate = moving && running && !a.model.clips.run ? 1.65 : 1;
      a.time += dt * rate;
      if (a.blend < 1 && a.prev) {
        a.blend = Math.min(1, a.blend + dt / 0.18); a.prevTime += dt;
        samplePose(a.model, a.prev, a.prevTime, a.bones);
        samplePose(a.model, a.clip, a.time, a.bones, a.blend);
      } else samplePose(a.model, a.clip, a.time, a.bones);
      if (talk || look) {
        const [hx, hy, hz] = a.model.head, nod = talk ? Math.sin(a.time * 3.1) * 0.06 : 0, yaw = clamp(look, -0.52, 0.52);
        turnBone(a.bones, NECK, hx, hy - 0.08, hz, yaw, nod, 0.5);
        turnBone(a.bones, HEAD, hx, hy - 0.08, hz, yaw, nod, 1);
      }
      return a;
    },
  };
  return a;
}

export const PLAYER_LOOK = { jacket: '#4d5548', shirt: '#5a2a30', pants: '#6f86a6', shoes: '#d8d9d4', skin: '#6b4330', hair: '#161514', hairStyle: 'short' };
export const NPC_MODELS = ['womanCasual', 'manJacket', 'manWorkwear', 'hiker', 'dogWalker', 'roadWorker', 'casualWalker'];

export function createCast(renderer) {
  const loaded = new Map(), stand = new Map(), pending = new Map();
  return {
    standIn(look) {
      let m = stand.get(look);
      if (!m) {
        const p = personModel(look);
        m = renderer.skin({ ...p, ...proceduralGait() }, renderer.texture({ width: 8, height: 1, data: p.pixels }, { nearest: true }));
        stand.set(look, m);
      }
      return m;
    },
    get: (id) => loaded.get(id),
    load(id, urgent = false) {
      if (!pending.has(id)) {
        pending.set(id, loadAsset('char-' + id, urgent).then((p) => {
          const m = renderer.skin({ id, vb: p.views.vb, idx: p.views.idx, box: p.box, near: p.near, far: p.far, clips: p.clips, anim: decodeAnim(p), alpha: p.alpha, head: p.head, drop: p.drop }, renderer.texture(p.images.tex));
          loaded.set(id, m);
          return m;
        }).catch((e) => { console.warn('Character unavailable:', id, e.message); pending.delete(id); return null; }));
      } else if (urgent) loadAsset('char-' + id, true).catch(() => {});
      return pending.get(id);
    },
  };
}
