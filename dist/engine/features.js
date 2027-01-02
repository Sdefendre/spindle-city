// Gameplay extras: GPS and waypoints, the repair garage, the EV picker and
// the landmark markers.
import { planRoadRoute } from '../route-planner.js';
import { navOverlays } from '../driving-view.js';
import { hit, service } from '../vehicle-core.js';
import { EVS, evName, saveEV } from './fleet.js';

const S = 1 / 1.5;
const $ = (id) => document.getElementById(id);

export function snapWaypoint(geo, p) {
  const road = geo.nearestRoad(p.x, p.y, true);
  if (road && Number.isFinite(road.distance) && road.distance < 180 && !geo.blocked(road.x, road.y)) return { x: road.x, y: road.y };
  const safe = geo.safePoint(p.x, p.y);
  return safe ? { x: safe.x, y: safe.y } : null;
}

// ---------- GPS and map waypoints ----------
export function createNavigation({ geo, player, places, renderer, toast, isStarted }) {
  let target = null, route = null, timer = 0, gps = -1, waypoint = null, view = null;
  const plan = () => { try { route = planRoadRoute(geo, player, target); } catch { route = null; } renderer.setRoute(route?.points); };
  function setTarget(point, label) {
    const clear = $('waypointClear');
    if (clear) clear.hidden = !waypoint;
    target = point ? { x: point.x, y: point.y, label: label || point.name || 'Waypoint' } : null;
    route = null; timer = 2;
    if (target) plan(); else renderer.setRoute(null);
  }
  function setWaypoint(point) {
    waypoint = point ? snapWaypoint(geo, point) : null;
    setTarget(waypoint, 'Waypoint');
    if (waypoint) toast('Waypoint set · follow the route');
    return waypoint;
  }

  navOverlays.add((c, t) => {
    const P = (p) => [t.ox + p.x * t.scale, t.oy + p.y * t.scale];
    if (t.full) view = { ...t };
    if (target && route?.points?.length) {
      c.beginPath();
      route.points.forEach((p, i) => (i ? c.lineTo(...P(p)) : c.moveTo(...P(p))));
      c.strokeStyle = waypoint ? '#b58cff' : '#17a9de'; c.lineWidth = t.full ? 3.2 : 2.6; c.lineJoin = 'round'; c.stroke();
    }
    if (waypoint) {
      c.save(); c.translate(...P(waypoint));
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-6, -11); c.arc(0, -13, 6.4, Math.PI * 0.86, Math.PI * 0.14); c.closePath();
      c.fillStyle = '#b58cff'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
      c.restore();
    }
    if (t.full) {
      c.font = '600 11px -apple-system,Arial'; c.fillStyle = '#4f5a66';
      c.fillText(waypoint ? 'Click the pin to clear the waypoint' : 'Click the map to set a waypoint', 12, t.h - 12);
    }
  });

  const big = $('bigmap'), toggle = $('mapViewToggle');
  big.style.cursor = 'crosshair';
  big.addEventListener('click', (e) => {
    if (!isStarted()) return;
    if (toggle.textContent.trim() !== 'Driving visualization') { toggle.click(); toast('Street map · click to set a waypoint'); return; }
    if (!view) return;
    const r = big.getBoundingClientRect(), k = Math.min(r.width / big.width, r.height / big.height);
    const cx = (e.clientX - r.left - (r.width - big.width * k) / 2) / k, cy = (e.clientY - r.top - (r.height - big.height * k) / 2) / k;
    if (cx < 0 || cy < 0 || cx > big.width || cy > big.height) return;
    const p = { x: (cx - view.ox) / view.scale, y: (cy - view.oy) / view.scale };
    if (waypoint && Math.hypot((waypoint.x - p.x) * view.scale, (waypoint.y - p.y) * view.scale - 10) < 18) {
      setWaypoint(null); toast('Waypoint cleared'); return;
    }
    if (p.x >= 0 && p.y >= 0 && p.x <= geo.W && p.y <= geo.H) setWaypoint(p);
  });
  const clear = document.createElement('button');
  clear.id = 'waypointClear'; clear.hidden = true; clear.type = 'button'; clear.textContent = 'Clear waypoint';
  clear.onclick = () => { setWaypoint(null); toast('Waypoint cleared'); };
  toggle.parentElement.prepend(clear);
  const caption = document.querySelector('.map-caption');
  if (caption) caption.textContent += ' · click the street map to set a waypoint';

  return {
    setWaypoint,
    cycle() {
      gps = gps + 1 >= places.length ? -1 : gps + 1;
      const p = places[gps];
      waypoint = null;
      setTarget(p || null, p?.name);
      toast(p ? 'GPS · ' + p.name : 'GPS off');
    },
    update(dt) {
      if (!target) return;
      if ((timer -= dt) <= 0) { timer = 2; plan(); }
      if (Math.hypot(player.x - target.x, player.y - target.y) < 26) {
        toast('Arrived · ' + target.label);
        gps = -1; waypoint = null; setTarget(null);
      }
    },
    draw(time) {
      if (!waypoint) return;
      const x = waypoint.x * S, z = waypoint.y * S, pulse = 0.82 + Math.sin(time * 2.8) * 0.18;
      renderer.fx.push(x, 12, z, 3, 0.7, 12, 0, 0.5 + 0.25 * pulse, 0.71, 0.55, 1, 3);
      renderer.fx.push(x, 0.18, z, 0, 1.15 * pulse, 1.15 * pulse, 0, 0.8, 0.9, 0.84, 1, 5);
    },
  };
}

// ---------- damage, repair and respray ----------
const SMOKE = { mobile: 4, balanced: 7, high: 10 };

export function createGarage({ geo, player, toast, getVehicle, closeMap, setWaypoint }) {
  const shop = geo.nearestRoad(player.x - 90, player.y - 100, true, true);
  navOverlays.add((c, t) => {
    const x = t.ox + shop.x * t.scale, y = t.oy + shop.y * t.scale;
    c.save();
    c.fillStyle = '#087354'; c.fillRect(x - 8, y - 8, 16, 16);
    c.font = 'bold 12px system-ui'; c.fillStyle = 'white'; c.fillText('+', x - 5, y + 4);
    if (t.full) { c.fillStyle = '#073d31'; c.fillText('Repair & respray', x + 11, y + 4); }
    c.restore();
  });
  const hud = document.createElement('div');
  hud.id = 'carHealth'; hud.hidden = true;
  hud.style.cssText = 'background:#101820da;color:white;border-radius:6px;padding:6px 9px;margin:0 0 7px auto;width:fit-content;font:700 11px system-ui';
  hud.innerHTML = '<div></div><progress aria-label="Vehicle health" max="100" style="width:100px;height:7px"></progress>';
  document.querySelector('.clock').prepend(hud);
  const selector = document.createElement('select');
  selector.id = 'driveEV'; selector.setAttribute('aria-label', 'Switch Tesla model');
  hud.append(selector);
  const bar = hud.querySelector('progress'), button = document.createElement('button');
  button.type = 'button'; button.id = 'garage';
  button.style.cssText = 'background:#087354;color:white;margin:6px 0;width:100%;min-height:44px';
  document.querySelector('.auto-route').after(button);

  const nearby = () => Math.hypot(player.x - shop.x, player.y - shop.y) < 14;
  const label = () => {
    const v = getVehicle();
    button.textContent = v && (nearby() || v.destroyed) ? (nearby() ? 'Repair & respray' : 'Roadside repair') : 'Route to garage';
  };
  new MutationObserver(label).observe($('mapOverlay'), { attributes: true, attributeFilter: ['class'] });
  label();
  button.onclick = () => {
    const v = getVehicle();
    if (!v || (!nearby() && !v.destroyed)) { setWaypoint(shop); closeMap(); return; }
    const result = service(v, { respray: nearby() });
    closeMap();
    toast(result.resprayed ? 'Repaired & resprayed' : 'Roadside repair complete');
  };

  let lastCar = null, wasNear = false;
  return {
    shop,
    update() {
      const v = getVehicle();
      if (v && hit(v, v.drive?.impact) && v.destroyed) toast('Wrecked · exit for another ride or open the map for repairs');
      if (v !== lastCar) { hud.hidden = !v; lastCar = v; }
      if (v) {
        const health = v.health ?? 100;
        if (bar.value !== health || !hud.firstChild.textContent || hud.dataset.model !== v.model) {
          selector.hidden = !v.evId; hud.dataset.model = v.model; bar.value = health;
          bar.style.accentColor = health <= 35 ? '#ff6851' : '#41dfac';
          hud.firstChild.textContent = health ? `${v.evId ? 'EV' : v.spec?.name || 'SUV'} · ${health}%` : 'WRECKED';
        }
      }
      const near = !!v && nearby();
      if (near && !wasNear) toast('Garage · open map to repair & respray');
      wasNear = near;
    },
    draw(renderer, t, tier, light) {
      renderer.fx.push(shop.x * S, 0.19, shop.y * S, 0, 5.05, 5.05, 0, 1, 0.21, 0.84, 0.65, 2);
      const v = getVehicle();
      if (!v || !(v.health <= 35)) return;
      const n = SMOKE[tier] || 7, s = Math.sin(v.heading), c = Math.cos(v.heading);
      for (let i = 0; i < n; i++) {
        const a = (t * 0.46 + i / n) % 1, drift = 1.75 - a * (0.7 + Math.abs(v.velocity || 0) * 0.28);
        const side = 0.5 + a * (1.15 + 0.28 * Math.sin(i + t)), size = (1.38 + 1.75 * a) / 2, g = (i % 2 ? 0.4 : 0.1) * light;
        renderer.fx.push(v.x * S + s * drift + c * side, 1.38 + a * 3.45, v.y * S + c * drift - s * side, 1, size, size, 0, (v.destroyed ? 0.9 : 0.75) * (1 - a * a), g, g, g * 1.05, 0);
      }
    },
  };
}

// ---------- EV picker ----------
export function replaceEV(car, id) {
  if (!car.evId || !Object.hasOwn(EVS, id) || car.evId === id) return false;
  car.evId = id; car.model = evName(id);
  return true;
}

export function bindEVSelector(car, load, toast, changed) {
  const start = $('startEV'), hud = $('driveEV');
  for (const select of [start, hud]) {
    for (const [id, name] of Object.entries(EVS)) select.add(new Option(name, id));
    select.value = car.evId;
    select.onchange = async () => {
      const id = select.value;
      if (id === car.evId) return;
      start.disabled = hud.disabled = true;
      try {
        await load(id);
        if (replaceEV(car, id)) {
          saveEV(id); changed?.(id);
          if (select === hud) toast(car.model);
        }
      } catch { toast('Vehicle unavailable. Check your connection and try again.'); }
      finally {
        start.value = hud.value = car.evId;
        start.disabled = hud.disabled = false;
        if (select === hud) select.blur();
      }
    };
  }
}

// ---------- landmark markers ----------
export function createMarkers(renderer, places) {
  const gems = renderer.makeBatch(renderer.models.gem, 16);
  return {
    gems,
    draw(eye, t, range) {
      gems.count = 0;
      for (const p of places) {
        const x = p.x * S, z = p.y * S;
        if (Math.hypot(x - eye[0], z - eye[2]) > range) continue;
        gems.push(x, 2.7 + Math.sin(t * 2) * 0.15, z, t, 0.8, 1, 0.5, 1);
        renderer.fx.push(x, 0.15, z, 0, 1.08, 1.08, 0, 1, 0.77, 0.96, 0.47, 2);
      }
    },
  };
}
