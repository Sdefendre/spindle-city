// Chase, walking and driver's cameras, plus the springs that give driving its weight.
import { clamp, damp, wrapAngle } from './math.js';

export const SHAKE_HIT = 1.5, HARD_HIT = 8;
const S = 1 / 1.5;

export function createCameraRig(geo) {
  const motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const rig = {
    yaw: 0, pitch: 0, distance: 4.9, snap: true, eye: [0, 2, 0], target: [0, 1.45, 0], fov: 68, roll: 0,
    baseFov: 68, shake: true, motion: 'system',
  };
  let speedFrac = 0, surge = 0, sway = 0, kick = 0, kickT = 0, kickDir = 1, accel = 0, lateral = 0;
  const smoothEye = [0, 2, 0];
  const reduced = () => rig.motion === 'on' || (rig.motion === 'system' && !!motionQuery?.matches);

  rig.configure = (prefs) => {
    if (prefs.motion) rig.motion = prefs.motion;
    if (prefs.fov > 0) rig.baseFov = rig.fov = prefs.fov;
    if (prefs.shake) rig.shake = prefs.shake === 'on';
  };
  rig.impact = (speed) => {
    if (reduced() || speed < SHAKE_HIT) return;
    kick = Math.max(kick, 0.14 + 0.86 * clamp((speed - SHAKE_HIT) / 20.5, 0, 1) ** 0.82);
    kickT = 0; kickDir = -kickDir;
  };
  rig.resetCar = (v) => {
    accel = lateral = surge = sway = 0;
    if (!v) return;
    v.drive = null; v.slip = v.pitch = v.roll = 0;
    v.root.userData.setTilt(0, 0); v.root.userData.setBrake(0);
  };
  rig.updateCar = (v, dt) => {
    const d = v.drive || {}, hit = d.impact >= SHAKE_HIT;
    accel = hit ? 0 : clamp(d.acceleration || 0, -14, 10);
    lateral = clamp(d.lateral || 0, -16, 16);
    const wobble = kick * Math.exp(-kickT * 6) * Math.sin(kickT * 16);
    if (reduced()) v.pitch = v.roll = 0;
    else {
      v.pitch = damp(v.pitch || 0, clamp(-(d.acceleration || 0) * 0.006, -0.042, 0.048) + wobble * 0.02, 9.5, dt);
      v.roll = damp(v.roll || 0, clamp(lateral * 0.0036, -0.058, 0.058) + wobble * 0.02 * kickDir, 8.5, dt);
    }
    v.root.userData.setTilt(v.pitch, v.roll);
    v.root.userData.setBrake(d.braking || d.reversing ? 1 : 0);
  };

  rig.update = (dt, { player, vehicle, firstPerson, rear, seat, aspect }) => {
    const px = player.x * S, pz = player.y * S, orbit = rear ? vehicle.heading : rig.yaw;
    const speed = vehicle?.velocity || 0, chase = !!vehicle && !firstPerson && !reduced();
    kickT += dt; if (kickT > 1.2) kick = 0;
    let extra = 0;
    if (chase) {
      const f = clamp(speed / 27, 0, 1);
      speedFrac = rig.snap ? f : damp(speedFrac, f, f > speedFrac ? 4.5 : 2.8, dt);
      surge = rig.snap ? 0 : damp(surge, accel >= 0 ? clamp(accel * 0.048, 0, 0.42) : clamp(accel * 0.028, -0.38, 0), 6, dt);
      sway = damp(sway, speed > 1.6 ? clamp(-lateral * 0.016, -0.2, 0.2) : 0, 6, dt);
      rig.fov = speed < 0 ? rig.baseFov : clamp(rig.baseFov + speedFrac * (7.5 + 3.5 * speedFrac) + surge * 3.2, rig.baseFov - 4, rig.baseFov + 14);
      extra = clamp(speedFrac * 1.35 + surge - clamp(-speed / 6, 0, 1) * 0.28, -0.55, 1.85);
    } else { speedFrac = surge = sway = 0; rig.fov = rig.baseFov; }

    const so = Math.sin(orbit), co = Math.cos(orbit);
    if (firstPerson) {
      const off = seat?.side || 0, h = vehicle?.heading || 0;
      rig.eye = [px + Math.cos(h) * off, seat?.height || (vehicle ? 1.25 : 1.75), pz - Math.sin(h) * off];
      const drop = seat ? Math.tan(seat.down + rig.pitch * 0.8) * 10 : Math.sin(rig.pitch) * 8;
      rig.target = [rig.eye[0] - so * 10, rig.eye[1] - drop, rig.eye[2] - co * 10];
      rig.snap = false;
      smoothEye[0] = rig.eye[0]; smoothEye[1] = rig.eye[1]; smoothEye[2] = rig.eye[2];
    } else {
      const dist = vehicle ? Math.max(6.2 + Math.max(0, 1 - aspect) * 8, rig.distance) + extra : rig.distance, sh = vehicle ? 0 : 0.4;
      let dx = so * dist + co * sh, dy = Math.max(0.85, 2.15 + rig.pitch * 2 + (vehicle ? 0.3 : 0)) - 1.45, dz = co * dist - so * sh;
      // Pull in ahead of walls.
      const flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
      if (flat > 0.01) {
        const hit = geo.wallHit(player.x, player.y, dx / flat, dz / flat, flat / S) * S;
        if (hit < flat) { const k = Math.max(0.7, hit / flat * len - 0.35) / len; dx *= k; dy *= k; dz *= k; }
      }
      const want = [px + dx, Math.max(0.7, 1.45 + dy), pz + dz];
      const rate = !vehicle ? (reduced() ? 12 : 9) : reduced() ? 18 : speed < -0.1 ? 14 : Math.max(7.6, 14 - 5 * speedFrac - 1.4 * clamp(Math.abs(lateral) / 12, 0, 1));
      const k = rig.snap ? 1 : 1 - Math.exp(-rate * dt);
      for (let i = 0; i < 3; i++) smoothEye[i] += (want[i] - smoothEye[i]) * k;
      rig.snap = false;
      rig.eye = [smoothEye[0] + co * sway, smoothEye[1] - speedFrac * 0.1, smoothEye[2] - so * sway];
      rig.target = [px, 1.45 - rig.pitch * 10, pz];
    }
    rig.roll = 0;
    if (kick && rig.shake && !reduced()) {
      const e = kick * Math.exp(-kickT * 7) * (firstPerson ? 0.52 : 1);
      rig.eye[0] += co * Math.sin(kickT * 24) * 0.2 * e * kickDir;
      rig.eye[2] -= so * Math.sin(kickT * 24) * 0.2 * e * kickDir;
      rig.eye[1] = Math.max(0.45, rig.eye[1] - Math.sin(kickT * 29) * 0.14 * e);
      rig.roll = Math.sin(kickT * 23) * 0.03 * e * kickDir;
    }
    return rig;
  };
  rig.follow = (heading, dt, firstPerson) => { rig.yaw += wrapAngle(heading - Math.PI - rig.yaw) * (1 - Math.exp(-(firstPerson ? 12 : 3.5) * dt)); };
  rig.look = (dx, dy) => { rig.yaw -= dx; rig.pitch = clamp(rig.pitch + dy, -0.65, 0.7); };
  return rig;
}

// Tap changes view; holding while driving looks back.
export function bindView(button, changeView, driving, now = () => performance.now()) {
  let start = null, consume = false;
  const held = () => start !== null && now() - start >= 250;
  button.onpointerdown = (e) => { consume = false; if (e.button !== 0 || !driving()) return; button.setPointerCapture?.(e.pointerId); start = now(); };
  button.onpointerup = () => { consume = held(); start = null; };
  button.onpointercancel = button.onlostpointercapture = () => { start = null; };
  button.oncontextmenu = (e) => { if (start !== null) e.preventDefault(); };
  button.onclick = (e) => { if (!consume || !e.detail) changeView(); consume = false; };
  return held;
}
