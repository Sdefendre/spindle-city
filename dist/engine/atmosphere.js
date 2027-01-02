// Time of day, weather and the lighting values derived from them.
import { solarCycle } from '../sky.js';
import { weatherAt, stepWeather, visibility } from '../weather.js';

export const toLinear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const C = Object.fromEntries(Object.entries({
  mist: '#99a9b6', moon: '#93b7ef', daySun: '#fff5e4', goldenSun: '#ffa052', daySky: '#b6d8f8', goldenSky: '#ecc298',
  nightSky: '#50638c', dayGround: '#6a6357', nightGround: '#101520', dayFog: '#b9cde0', goldenFog: '#d8bea4', nightFog: '#202f4a',
}).map(([k, v]) => [k, toLinear(v)]));

export function lighting(hour, weather, far) {
  const s = solarCycle(hour), { day, low } = s, night = 1 - day, { cloud, fog, wet, rain } = weather;
  const sunDir = s.y < 0 ? [-s.x, -s.y, -s.z] : [s.x, s.y, s.z];
  // Keep grazing light a little above the horizon so shadows stay usable.
  const lift = Math.max(sunDir[1], 0.12), l = Math.hypot(sunDir[0], lift, sunDir[2]);
  const light = [sunDir[0] / l, lift / l, sunDir[2] / l];
  const sun = mul(mix(mix(C.daySun, C.goldenSun, low), C.moon, night), s.intensity * (1 - 0.89 * cloud) / Math.PI * 0.85);
  const hemi = (0.46 + (0.26 + 0.48 * cloud) * day) / Math.PI;
  const env = 0.66 * (0.2 + 0.8 * day);
  const skyCol = mix(mix(mix(C.daySky, C.goldenSky, low * 0.48 * day), C.nightSky, night), C.mist, cloud * 0.55 * day);
  const ambSky = mul(mix(skyCol, [0.8, 0.8, 0.8], 0.3 * day), hemi + env * 0.85);
  const ambGround = mul(mix(C.dayGround, C.nightGround, night), hemi + env * 1.5);
  const fogCol = mix(mix(mix(C.dayFog, C.goldenFog, low * 0.88), C.nightFog, night), C.mist, cloud * day);
  const vis = visibility({}, far, day, fog);
  return {
    day, night, low, gold: low * (1 - night * night), cloud, rain, wet, fog,
    sunPath: [s.x, s.y, s.z], light, sun, ambSky, ambGround, fogCol, near: vis.near, far: vis.far,
    exposure: s.exposure, beam: Math.max(night, rain * 0.46, fog * 0.55),
  };
}

export function clockLabel(hour, cityName, atmo, weatherName) {
  const h = Math.floor(hour), m = Math.floor((hour - h) * 60);
  const phase = atmo.day < 0.15 ? 'NIGHT' : atmo.low > 0.45 ? (hour < 12 ? 'SUNRISE' : 'GOLDEN HOUR') : 'DAYLIGHT';
  return { time: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'), label: cityName.toUpperCase() + ' · ' + phase + ' · ' + weatherName.toUpperCase() };
}

export function createClock(cityId, storage, override) {
  const KEY = 'spindle-clock-v1:' + cityId, LEGACY = 'spindle-extras-v1:' + cityId;
  const st = { hour: 15.25 };
  const save = () => { try { storage.setItem(KEY, JSON.stringify(st)); } catch { /* storage unavailable */ } };
  try {
    const cur = storage.getItem(KEY), old = storage.getItem(LEGACY), saved = JSON.parse(cur || old || '{}');
    if (Number.isFinite(saved.hour)) { st.hour = saved.hour; if (!cur && old) save(); }
  } catch { /* fall back to mid-afternoon */ }
  const weather = stepWeather(null, weatherAt(st.hour, override));
  let timer = 0;
  return {
    state: st, weather, save,
    skip() { st.hour = (st.hour + 3) % 24; },
    // One game hour lasts 50 seconds: a 20-minute day.
    tick(dt) {
      st.hour = (st.hour + dt / 50) % 24;
      if (dt) stepWeather(weather, weatherAt(st.hour, override), dt);
      if ((timer += dt) > 10) { timer = 0; save(); }
    },
  };
}
